//! Authentication-service orchestration for staged mailbox consent.
use super::pg::{AttemptInfo, PgYandexStore};
use super::*;
use email_core::inbox_link_completion::LinkCompletionToken;
use sqlx::PgPool;
use std::sync::Arc;

/// Configured OAuth alone does not establish that email activation is deployed.
pub(crate) struct YandexMailboxService {
    flow: YandexMailFlow,
    store: PgYandexStore<rox_kms::AwsKms>,
    cipher: Arc<YandexGrantCipher<rox_kms::AwsKms>>,
    db: PgPool,
}
impl YandexMailboxService {
    pub(crate) fn new(
        db: PgPool,
        config: YandexMailConfig,
        key: AccountLinkStateKey,
        kms: rox_kms::AwsKms,
    ) -> Result<Self, YandexMailError> {
        let cipher = Arc::new(YandexGrantCipher::new(kms, config.token_kms_key_id.clone()));
        let flow = YandexMailFlow::with_state_key(config, key)?;
        Ok(Self {
            flow,
            store: PgYandexStore::new(db.clone(), cipher.clone()),
            cipher,
            db,
        })
    }
    /// Deliberate rollout fence. Replace with a configured, working email
    /// activation port, not merely a flag or client credentials.
    pub(crate) fn activation_ready(&self) -> bool {
        false
    }

    pub(crate) async fn begin(
        &self,
        owner: Uuid,
        actor: String,
        return_uri: String,
        reconnect: Option<Uuid>,
    ) -> Result<YandexAuthorizationStart, YandexMailError> {
        if !self.activation_ready() {
            return Err(YandexMailError::ActivationNotReady);
        }
        let device = match reconnect {
            Some(link) => self.store.reconnect_device(owner, &actor, link).await?,
            None => None,
        };
        let store = self.store.for_start(actor, return_uri, reconnect);
        self.flow.begin(&store, owner, device, Utc::now()).await
    }
    pub(crate) async fn callback_info(&self, state: &str) -> Result<AttemptInfo, YandexMailError> {
        let (attempt, owner) = self.flow.callback_identity(state, Utc::now())?;
        self.store.attempt_info(attempt, owner).await
    }
    pub(crate) async fn cancel(&self, info: &AttemptInfo) -> Result<(), YandexMailError> {
        self.store.cancel_attempt(info.id, info.owner_uuid).await
    }
    /// Only stage. Without completed IMAP verification and the owner
    /// activation port, no completion token is returned or success reported.
    pub(crate) async fn stage_callback(
        &self,
        state: &str,
        code: &str,
    ) -> Result<AttemptInfo, YandexMailError> {
        if !self.activation_ready() {
            return Err(YandexMailError::ActivationNotReady);
        }
        let grant = self
            .flow
            .complete_callback(&self.store, state, code, Utc::now())
            .await?;
        let completion = LinkCompletionToken::generate();
        self.store
            .stage_verified(&grant, &completion.digest())
            .await
    }
    // Called only by the future authenticated email-service mTLS RPC;
    // canonical owner mapping and both generations must match live rows.
    #[allow(dead_code)]
    pub(crate) async fn runtime_access(
        &self,
        owner_user_id: &str,
        link: Uuid,
        sync_generation: i64,
        grant_generation: i64,
        now: DateTime<Utc>,
    ) -> Result<YandexAccessGrant, YandexMailError> {
        let owner: Uuid = sqlx::query_scalar(r#"SELECT rox_user_id FROM "User" WHERE id=$1"#)
            .bind(owner_user_id)
            .fetch_optional(&self.db)
            .await
            .map_err(|_| YandexMailError::Unavailable)?
            .ok_or(YandexMailError::InvalidAttempt)?;
        self.flow
            .refresh_for_link(
                &self.store,
                &self.cipher,
                owner,
                link,
                sync_generation,
                grant_generation,
                now,
            )
            .await
    }
    pub(crate) async fn collect_expired(&self) -> Result<u64, YandexMailError> {
        self.store.collect_expired(256).await
    }
}
