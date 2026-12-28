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
    email_rpc: email_service_rpc::client::EmailRpcClient,
    enrollment_enabled: bool,
}
impl YandexMailboxService {
    pub(crate) fn new(
        db: PgPool,
        config: YandexMailConfig,
        key: AccountLinkStateKey,
        kms: rox_kms::AwsKms,
        email_rpc: email_service_rpc::client::EmailRpcClient,
        enrollment_enabled: bool,
    ) -> Result<Self, YandexMailError> {
        let cipher = Arc::new(YandexGrantCipher::new(kms, config.token_kms_key_id.clone()));
        let flow = YandexMailFlow::with_state_key(config, key)?;
        Ok(Self {
            flow,
            store: PgYandexStore::new(db.clone(), cipher.clone()),
            cipher,
            db,
            email_rpc,
            enrollment_enabled,
        })
    }
    /// Configured mailbox credentials, actual email RPC client and explicit rollout fence.
    pub(crate) fn activation_ready(&self) -> bool {
        self.enrollment_enabled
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
    /// Verify both fixed mail protocols over the auth-only mTLS RPC, stage
    /// the sealed grant and hand only an opaque completion proof to the
    /// consenting browser. The browser must still finish as the owner.
    pub(crate) async fn stage_callback(
        &self,
        state: &str,
        code: &str,
    ) -> Result<LinkCompletionToken, YandexMailError> {
        use email_service_rpc::service::YandexMailConsent;
        if !self.activation_ready() {
            return Err(YandexMailError::ActivationNotReady);
        }
        let grant = self
            .flow
            .complete_callback(&self.store, state, code, Utc::now())
            .await?;
        let info = self
            .store
            .attempt_info(grant.attempt_id, grant.owner)
            .await?;
        let owner = email_service_rpc::api::RoxUserIdStr::try_from(info.owner_user_id.clone())
            .map_err(|_| YandexMailError::InvalidAttempt)?;
        let receipt = self
            .email_rpc
            .verify_yandex_consent(email_service_rpc::api::YandexMailConsentRequest {
                owner_user_id: owner,
                link_id: info.candidate_link_id,
                sync_generation: info.candidate_sync_generation,
                grant_generation: info.candidate_grant_generation,
                provider_subject: grant.identity.subject.clone(),
                provider_email: grant.identity.email.clone(),
                access_token: zeroize::Zeroizing::new(
                    grant.tokens.access_token().expose().to_owned(),
                ),
                expires_at: grant.tokens.expires_at,
            })
            .await
            .map_err(|_| YandexMailError::Unavailable)?;
        let completion = LinkCompletionToken::generate();
        self.store
            .stage_verified(
                &grant,
                &completion.digest(),
                receipt.verification_id,
                receipt.expires_at,
            )
            .await?;
        Ok(completion)
    }
    // Called only by the authenticated email-service mTLS RPC; canonical
    // owner mapping and both generations must match live rows.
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
        let expired = self.store.collect_expired(256).await?;
        let released = self.store.erase_released(256).await?;
        Ok(expired.saturating_add(released))
    }
}
