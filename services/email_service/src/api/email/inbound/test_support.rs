//! Test doubles for the inbound adapter: a store kept in memory and the signature
//! a trusted caller sends.

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

use super::*;

/// Deterministic in-memory directory & message store for inbound email delivery.
#[derive(Default)]
pub struct InMemoryInboundStore {
    state: Mutex<InMemoryInboundState>,
}

#[derive(Default)]
struct InMemoryInboundState {
    mailboxes_by_handle: HashMap<String, InboundMailboxRecord>,
    mailboxes_by_account: HashMap<Uuid, InboundMailboxRecord>,
    account_by_profile: HashMap<String, Uuid>,
    account_by_rox_user: HashMap<Uuid, Uuid>,
    messages_by_account: HashMap<Uuid, Vec<StoredInboundMessage>>,
    dedup_index: HashMap<(Uuid, String), StoredInboundMessage>,
    thread_index: HashMap<(Uuid, String), Uuid>,
    sign_in_handles: HashSet<String>,
}

impl InMemoryInboundStore {
    /// Creates an empty in-memory directory and message store.
    pub fn new() -> Self {
        Self::default()
    }

    /// Registers or updates a mailbox record in the directory.
    pub fn register_mailbox(&self, record: InboundMailboxRecord) {
        let mut guard = self.state.lock().expect("in-memory inbound store poisoned");
        let state = &mut *guard;
        if let Some(previous) = state.mailboxes_by_account.get(&record.account_id)
            && previous.handle != record.handle
        {
            let old_handle = previous.handle.clone();
            state.mailboxes_by_handle.remove(&old_handle);
        }
        state
            .mailboxes_by_handle
            .insert(record.handle.clone(), record.clone());
        state.mailboxes_by_account.insert(record.account_id, record);
    }

    /// Records that somebody signs in with the address of `handle`.
    pub fn register_sign_in_address(&self, handle: &MailboxHandle) {
        let mut guard = self.state.lock().expect("in-memory inbound store poisoned");
        guard.sign_in_handles.insert(handle.as_str().to_owned());
    }

    /// Registers an identity link from `user_profile_id` / optional `rox_user_id`
    /// to an immutable `account_id` for caller sender verification tests.
    pub fn register_account_link(
        &self,
        account_id: Uuid,
        user_profile_id: impl Into<String>,
        rox_user_id: Option<Uuid>,
    ) {
        let mut guard = self.state.lock().expect("in-memory inbound store poisoned");
        guard
            .account_by_profile
            .insert(user_profile_id.into(), account_id);
        if let Some(rox_user_id) = rox_user_id {
            guard.account_by_rox_user.insert(rox_user_id, account_id);
        }
    }

    /// Returns all messages stored for `account_id` in delivery order.
    pub fn messages_for_account(&self, account_id: Uuid) -> Vec<StoredInboundMessage> {
        let guard = self.state.lock().expect("in-memory inbound store poisoned");
        guard
            .messages_by_account
            .get(&account_id)
            .cloned()
            .unwrap_or_default()
    }

    /// Returns total stored messages across all accounts.
    pub fn total_message_count(&self) -> usize {
        let guard = self.state.lock().expect("in-memory inbound store poisoned");
        guard.dedup_index.len()
    }
}

impl InboundMailboxLookup for InMemoryInboundStore {
    fn lookup_by_handle<'a>(
        &'a self,
        handle: &'a str,
    ) -> BoxFuture<'a, Result<Option<InboundMailboxRecord>, InboundEmailError>> {
        let result = (|| {
            let Ok(parsed) = MailboxHandle::parse_issued_normalized(handle) else {
                return Ok(None);
            };
            let guard = self
                .state
                .lock()
                .map_err(|_| InboundEmailError::StorageUnavailable)?;
            Ok(guard.mailboxes_by_handle.get(parsed.as_str()).cloned())
        })();
        Box::pin(async move { result })
    }

    fn receives_sign_in_mail<'a>(
        &'a self,
        handle: &'a MailboxHandle,
    ) -> BoxFuture<'a, Result<bool, InboundEmailError>> {
        let result = self
            .state
            .lock()
            .map(|guard| guard.sign_in_handles.contains(handle.as_str()))
            .map_err(|_| InboundEmailError::StorageUnavailable);
        Box::pin(async move { result })
    }

    fn lookup_by_account(
        &self,
        account_id: Uuid,
    ) -> BoxFuture<'_, Result<Option<InboundMailboxRecord>, InboundEmailError>> {
        let result = self
            .state
            .lock()
            .map(|guard| guard.mailboxes_by_account.get(&account_id).cloned())
            .map_err(|_| InboundEmailError::StorageUnavailable);
        Box::pin(async move { result })
    }

    fn resolve_account_id<'a>(
        &'a self,
        user_profile_id: &'a str,
        rox_user_id: Option<Uuid>,
    ) -> BoxFuture<'a, Result<Option<Uuid>, InboundEmailError>> {
        let result = self
            .state
            .lock()
            .map(|guard| {
                guard
                    .account_by_profile
                    .get(user_profile_id)
                    .copied()
                    .or_else(|| {
                        rox_user_id.and_then(|id| guard.account_by_rox_user.get(&id).copied())
                    })
            })
            .map_err(|_| InboundEmailError::StorageUnavailable);
        Box::pin(async move { result })
    }
}

impl InboundMessageStore for InMemoryInboundStore {
    fn deliver_idempotent<'a>(
        &'a self,
        draft: InboundMessageDraft,
    ) -> BoxFuture<'a, Result<DeliveryRecord, InboundEmailError>> {
        let result = (|| {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| InboundEmailError::StorageUnavailable)?;
            let state = &mut *guard;
            let dedup_key = (draft.recipient_account_id, draft.message_id.clone());
            if let Some(existing) = state.dedup_index.get(&dedup_key) {
                return Ok(DeliveryRecord {
                    message: existing.clone(),
                    deduplicated: true,
                    in_mailbox: true,
                });
            }

            // Thread strictly within `recipient_account_id`'s mailbox only.
            let mut thread_id = draft.in_reply_to.as_ref().and_then(|parent_id| {
                state
                    .thread_index
                    .get(&(draft.recipient_account_id, parent_id.clone()))
                    .copied()
            });
            if thread_id.is_none() {
                for reference_id in draft.references.iter().rev() {
                    if let Some(&found) = state
                        .thread_index
                        .get(&(draft.recipient_account_id, reference_id.clone()))
                    {
                        thread_id = Some(found);
                        break;
                    }
                }
            }
            let thread_id = thread_id.unwrap_or_else(Uuid::now_v7);

            let stored = StoredInboundMessage {
                id: Uuid::now_v7(),
                recipient_account_id: draft.recipient_account_id,
                recipient_address: draft.recipient_address,
                envelope_from: draft.envelope_from,
                message_id: draft.message_id.clone(),
                in_reply_to: draft.in_reply_to,
                references: draft.references,
                thread_id,
                subject: draft.subject,
                text_body: draft.text_body,
                html_body: draft.html_body,
                attachments: draft.attachments,
                received_at_unix: draft.received_at_unix,
            };

            state
                .thread_index
                .insert((draft.recipient_account_id, draft.message_id), thread_id);
            state.dedup_index.insert(dedup_key, stored.clone());
            state
                .messages_by_account
                .entry(draft.recipient_account_id)
                .or_default()
                .push(stored.clone());

            Ok(DeliveryRecord {
                message: stored,
                deduplicated: false,
                in_mailbox: true,
            })
        })();
        Box::pin(async move { result })
    }
}

/// Computes the lowercase hex RFC 2104 HMAC-SHA256 signature over
/// `"{timestamp_unix_secs}.{raw_body}"`.
pub fn compute_inbound_signature(
    secret: &str,
    timestamp_unix_secs: i64,
    raw_body: &[u8],
) -> String {
    let prefix = format!("{timestamp_unix_secs}.");
    let mut message = Vec::with_capacity(prefix.len() + raw_body.len());
    message.extend_from_slice(prefix.as_bytes());
    message.extend_from_slice(raw_body);
    hex_encode(&hmac_sha256(secret.as_bytes(), &message))
}
