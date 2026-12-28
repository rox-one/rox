//! Server-side Yandex Mail OAuth grant building blocks, separate from ROX SSO.
//!
//! The browser sees only an authorization URL and signed state. A future
//! enrollment adapter must claim the pending attempt atomically, verify the
//! mailbox via the IMAP transport, and commit a fenced link and sealed grant.
//! Until that wiring exists, no HTTP route or provider offer uses this module.

use crate::account_link_state::{
    AccountLinkStateKey, YandexMailState, sign_yandex_mail_state, verify_yandex_mail_state,
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use chrono::{DateTime, Duration, Utc};
use reqwest::{Client, Response, StatusCode, header};
use rox_kms::{
    ContextKey, EncryptionContext, EnvelopeCipher, Kms, KmsKeyId, Plaintext, Purpose,
    SchemeVersion, SealedEnvelope, SecretString,
};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use url::Url;
use uuid::Uuid;
use zeroize::{ZeroizeOnDrop, Zeroizing};

pub(crate) mod host;
pub mod pg;

/// Keep registered callback distinct from any sign-in route.
pub const REDIRECT_URI: &str = "https://app.rox.one/auth/oauth2/yandex/callback";
const AUTHORIZE_URL: &str = "https://oauth.yandex.com/authorize";
const TOKEN_URL: &str = "https://oauth.yandex.com/token";
const REVOKE_URL: &str = "https://oauth.yandex.com/revoke_token";
const USERINFO_URL: &str = "https://login.yandex.ru/info";
const SCOPES: [&str; 3] = ["login:email", "mail:imap_full", "mail:smtp"];
const DEVICE_NAME: &str = "ROX Mail";
const MAX_RESPONSE: usize = 64 * 1024;

/// No error retains provider descriptions, URLs, credentials or response bodies.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum YandexMailError {
    #[error("Yandex Mail OAuth is not configured correctly")]
    InvalidConfiguration,
    #[error("Yandex Mail authorization state is invalid or expired")]
    InvalidState,
    #[error("Yandex Mail authorization attempt was already consumed or unavailable")]
    InvalidAttempt,
    #[error("Yandex Mail grant must be authorized again")]
    ReauthorizationRequired,
    #[error("Yandex Mail required permissions were not granted")]
    MissingPermissions,
    #[error("Yandex Mail returned an invalid account identity")]
    InvalidIdentity,
    #[error("Yandex Mail enrollment is not ready")]
    ActivationNotReady,
    #[error("a professional subscription is required to link an additional inbox")]
    PaymentRequired,
    #[error("too many pending connect attempts")]
    TooManyAttempts { retry_at: DateTime<Utc> },
    #[error("Yandex Mail mailbox ownership or identity changed")]
    OwnershipConflict,
    #[error("Yandex Mail authorization is temporarily unavailable")]
    Unavailable,
    #[error("Yandex Mail grant encryption is unavailable")]
    EncryptionUnavailable,
    #[error("Yandex does not support revocation of this non-device token")]
    RevocationUnsupported,
}

/// Own application credentials. Do not derive Debug or serialize this type.
pub struct YandexMailConfig {
    client_id: String,
    client_secret: SecretString,
    /// The dedicated envelope key; do not share with Microsoft or password keys.
    pub token_kms_key_id: KmsKeyId,
}

impl YandexMailConfig {
    /// Unset all three disables the provider; never silently accept a partial config.
    pub fn from_values(
        client_id: Option<&str>,
        client_secret: Option<&str>,
        token_kms_key_id: Option<&str>,
    ) -> Result<Option<Self>, YandexMailError> {
        let blank = |v: Option<&str>| v.is_none_or(|s| s.trim().is_empty());
        if blank(client_id) && blank(client_secret) && blank(token_kms_key_id) {
            return Ok(None);
        }
        let (Some(client_id), Some(client_secret), Some(key)) =
            (client_id, client_secret, token_kms_key_id)
        else {
            return Err(YandexMailError::InvalidConfiguration);
        };
        if blank(Some(client_id))
            || blank(Some(client_secret))
            || !client_id.bytes().all(|b| b.is_ascii_graphic() && b != b':')
            || !valid_secret(client_secret)
            || blank(Some(key))
        {
            return Err(YandexMailError::InvalidConfiguration);
        }
        Ok(Some(Self {
            client_id: client_id.to_owned(),
            client_secret: SecretString::new(client_secret.to_owned()),
            token_kms_key_id: key
                .parse()
                .map_err(|_| YandexMailError::InvalidConfiguration)?,
        }))
    }
}

/// A verified provider subject and mailbox identity, never from browser input.
#[derive(Clone, PartialEq, Eq)]
pub struct YandexIdentity {
    pub subject: String,
    pub email: String,
}

/// The token pair remains in memory until its refresh grant is sealed.
/// Never derive Serialize or Debug; only the backend may access these values.
pub struct YandexTokens {
    access: SecretString,
    refresh: SecretString,
    pub expires_at: DateTime<Utc>,
}
impl YandexTokens {
    pub fn access_token(&self) -> &SecretString {
        &self.access
    }
    pub fn refresh_token(&self) -> &SecretString {
        &self.refresh
    }
}

/// Wire values clear their backing buffers even on validation failure.
#[derive(Deserialize, ZeroizeOnDrop)]
struct TokenWire {
    access_token: String,
    refresh_token: String,
    token_type: String,
    expires_in: i64,
    scope: Option<String>,
}

impl TokenWire {
    fn validate(mut self, now: DateTime<Utc>) -> Result<YandexTokens, YandexMailError> {
        if !self.token_type.eq_ignore_ascii_case("bearer")
            || !valid_secret(&self.access_token)
            || !valid_secret(&self.refresh_token)
            || self.expires_in <= 0
        {
            return Err(YandexMailError::Unavailable);
        }
        // Yandex omits scope when the full requested set is granted.
        if let Some(scope) = &self.scope {
            let got: Vec<&str> = scope
                .split(|c: char| c.is_whitespace() || c == ',')
                .filter(|s| !s.is_empty())
                .collect();
            if !SCOPES.iter().all(|required| got.contains(required)) {
                return Err(YandexMailError::MissingPermissions);
            }
        }
        let expires_at = Duration::try_seconds(self.expires_in)
            .and_then(|ttl| now.checked_add_signed(ttl))
            .ok_or(YandexMailError::Unavailable)?;
        Ok(YandexTokens {
            access: SecretString::new(std::mem::take(&mut self.access_token)),
            refresh: SecretString::new(std::mem::take(&mut self.refresh_token)),
            expires_at,
        })
    }
}

fn valid_secret(s: &str) -> bool {
    !s.is_empty() && s.len() <= 4096 && s.bytes().all(|b| b.is_ascii_graphic())
}

/// A pending attempt is owned by a ROX account, not by the provider identity.
/// The repository must seal the verifier at rest and atomically consume it.
pub struct PendingYandexMail {
    state: YandexMailState,
    verifier: Zeroizing<String>,
    device_id: Uuid,
}
impl PendingYandexMail {
    pub fn attempt_id(&self) -> Uuid {
        self.state.attempt
    }
    pub fn owner(&self) -> Uuid {
        self.state.owner
    }
    pub fn expires_at(&self) -> i64 {
        self.state.exp
    }
    pub fn device_id(&self) -> Uuid {
        self.device_id
    }
    /// For an encrypted repository only. Never return this in an HTTP response.
    pub fn verifier(&self) -> &str {
        &self.verifier
    }
    /// Restore a claimed, decrypted pending attempt from its owner-bound row.
    /// This does not bypass the signed-state verification in complete_callback.
    pub fn restore(
        id: Uuid,
        owner: Uuid,
        exp: i64,
        device_id: Uuid,
        verifier: String,
    ) -> Result<Self, YandexMailError> {
        let verifier = Zeroizing::new(verifier);
        if id.is_nil()
            || owner.is_nil()
            || device_id.is_nil()
            || verifier.len() != 43
            || !verifier
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        {
            return Err(YandexMailError::InvalidAttempt);
        }
        Ok(Self {
            state: YandexMailState::new(id, owner, exp),
            verifier,
            device_id,
        })
    }
}

/// Port for a real transactional attempt repository. A successful claim must
/// consume exactly once, reject expired/wrong-owner attempts, and survive
/// multiple service replicas. A process-local implementation is not production.
#[async_trait::async_trait]
pub trait YandexPendingStore: Send + Sync {
    async fn insert(&self, pending: PendingYandexMail) -> Result<(), YandexMailError>;
    async fn claim(
        &self,
        attempt: Uuid,
        owner: Uuid,
        now: i64,
    ) -> Result<PendingYandexMail, YandexMailError>;
}

/// Only this value is sent to the browser. The verifier stays in the store.
pub struct YandexAuthorizationStart {
    pub authorization_url: Url,
    pub attempt_id: Uuid,
}

/// A successful provider callback, not an email link. The owner must still
/// confirm enrollment and pass entitlement/ownership and protocol verification.
pub struct VerifiedYandexGrant {
    pub owner: Uuid,
    pub attempt_id: Uuid,
    pub device_id: Uuid,
    pub identity: YandexIdentity,
    pub tokens: YandexTokens,
}

/// The provider client is constructed with fixed service URLs in production,
/// no redirects and a bounded request timeout.
pub struct YandexMailFlow {
    client: Client,
    config: YandexMailConfig,
    state_key: AccountLinkStateKey,
    authorize_url: Url,
    token_url: Url,
    userinfo_url: Url,
    revoke_url: Url,
}

impl YandexMailFlow {
    pub fn new(config: YandexMailConfig, state_secret: &str) -> Result<Self, YandexMailError> {
        let state_key = AccountLinkStateKey::new(state_secret)
            .map_err(|_| YandexMailError::InvalidConfiguration)?;
        Self::with_state_key(config, state_key)
    }

    pub(crate) fn with_state_key(
        config: YandexMailConfig,
        state_key: AccountLinkStateKey,
    ) -> Result<Self, YandexMailError> {
        Ok(Self {
            client: Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .timeout(std::time::Duration::from_secs(15))
                .build()
                .map_err(|_| YandexMailError::Unavailable)?,
            state_key,
            config,
            authorize_url: Url::parse(AUTHORIZE_URL)
                .map_err(|_| YandexMailError::InvalidConfiguration)?,
            token_url: Url::parse(TOKEN_URL).map_err(|_| YandexMailError::InvalidConfiguration)?,
            userinfo_url: Url::parse(USERINFO_URL)
                .map_err(|_| YandexMailError::InvalidConfiguration)?,
            revoke_url: Url::parse(REVOKE_URL)
                .map_err(|_| YandexMailError::InvalidConfiguration)?,
        })
    }

    /// Call only after authenticating the owner and checking mailbox entitlement.
    /// Reconnect uses the stable device ID from the authorized existing grant.
    pub async fn begin(
        &self,
        store: &impl YandexPendingStore,
        owner: Uuid,
        existing_device: Option<Uuid>,
        now: DateTime<Utc>,
    ) -> Result<YandexAuthorizationStart, YandexMailError> {
        if owner.is_nil() || existing_device.is_some_and(|id| id.is_nil()) {
            return Err(YandexMailError::InvalidAttempt);
        }
        let id = rox_uuid::generate_uuid_v7();
        let device_id = existing_device.unwrap_or(id);
        let verifier = Zeroizing::new(URL_SAFE_NO_PAD.encode(rand::random::<[u8; 32]>()));
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
        let exp = (now + Duration::minutes(10)).timestamp();
        let state = YandexMailState::new(id, owner, exp);
        let signed = sign_yandex_mail_state(&state, &self.state_key)
            .map_err(|_| YandexMailError::InvalidState)?;
        let mut url = self.authorize_url.clone();
        url.query_pairs_mut()
            .append_pair("response_type", "code")
            .append_pair("client_id", &self.config.client_id)
            .append_pair("redirect_uri", REDIRECT_URI)
            .append_pair("scope", &SCOPES.join(","))
            .append_pair("state", &signed)
            .append_pair("code_challenge", &challenge)
            .append_pair("code_challenge_method", "S256")
            .append_pair("device_id", &device_id.to_string())
            .append_pair("device_name", DEVICE_NAME);
        store
            .insert(PendingYandexMail {
                state,
                verifier,
                device_id,
            })
            .await?;
        Ok(YandexAuthorizationStart {
            authorization_url: url,
            attempt_id: id,
        })
    }

    /// Resolve authenticated callback identifiers for a safe error redirect.
    pub(crate) fn callback_identity(
        &self,
        signed_state: &str,
        now: DateTime<Utc>,
    ) -> Result<(Uuid, Uuid), YandexMailError> {
        let state = verify_yandex_mail_state(signed_state, &self.state_key, now.timestamp())
            .map_err(|_| YandexMailError::InvalidState)?;
        Ok((state.attempt, state.owner))
    }

    /// Validate signed state and consume the owner-bound attempt before
    /// exchanging the one-use code. The returned grant still needs protocol
    /// verification and an authenticated owner confirmation before promotion.
    pub async fn complete_callback(
        &self,
        store: &impl YandexPendingStore,
        signed_state: &str,
        code: &str,
        now: DateTime<Utc>,
    ) -> Result<VerifiedYandexGrant, YandexMailError> {
        let state = verify_yandex_mail_state(signed_state, &self.state_key, now.timestamp())
            .map_err(|_| YandexMailError::InvalidState)?;
        if !valid_secret(code) {
            return Err(YandexMailError::InvalidAttempt);
        }
        let pending = store
            .claim(state.attempt, state.owner, now.timestamp())
            .await?;
        if pending.state != state {
            return Err(YandexMailError::InvalidAttempt);
        }
        let device_id = pending.device_id.to_string();
        let tokens = self
            .token(
                &[
                    ("grant_type", "authorization_code"),
                    ("code", code),
                    ("code_verifier", pending.verifier()),
                    ("device_id", &device_id),
                    ("device_name", DEVICE_NAME),
                    ("redirect_uri", REDIRECT_URI),
                ],
                now,
            )
            .await?;
        let identity = self.identity(tokens.access_token()).await?;
        Ok(VerifiedYandexGrant {
            owner: state.owner,
            attempt_id: state.attempt,
            device_id: pending.device_id,
            identity,
            tokens,
        })
    }

    /// Call under a durable, generation-fenced refresh lock. The caller must
    /// atomically persist the newly sealed refresh token before exposing access,
    /// and never write over a revoked or reconnected grant.
    pub async fn refresh_verified(
        &self,
        expected: &YandexIdentity,
        refresh: &SecretString,
        now: DateTime<Utc>,
    ) -> Result<YandexTokens, YandexMailError> {
        if !valid_secret(refresh.expose()) {
            return Err(YandexMailError::ReauthorizationRequired);
        }
        let tokens = self
            .token(
                &[
                    ("grant_type", "refresh_token"),
                    ("refresh_token", refresh.expose()),
                ],
                now,
            )
            .await?;
        if self.identity(tokens.access_token()).await? != *expected {
            return Err(YandexMailError::InvalidIdentity);
        }
        Ok(tokens)
    }

    /// Best-effort remote device token revocation after local generation fence.
    /// A disconnected account must remain inaccessible even if Yandex is down.
    pub async fn revoke(&self, access: &SecretString) -> Result<(), YandexMailError> {
        if !valid_secret(access.expose()) {
            return Err(YandexMailError::ReauthorizationRequired);
        }
        let response = self
            .client
            .post(self.revoke_url.clone())
            .basic_auth(
                &self.config.client_id,
                Some(self.config.client_secret.expose()),
            )
            .form(&[("access_token", access.expose())])
            .send()
            .await
            .map_err(|_| YandexMailError::Unavailable)?;
        let status = response.status();
        let body = bounded_body(response).await?;
        if status == StatusCode::OK {
            #[derive(Deserialize)]
            struct Revoked {
                status: String,
            }
            let revoked: Revoked =
                serde_json::from_slice(&body).map_err(|_| YandexMailError::Unavailable)?;
            if revoked.status == "ok" {
                return Ok(());
            }
        }
        Err(classify_error(status, &body))
    }

    async fn token(
        &self,
        form: &[(&str, &str)],
        now: DateTime<Utc>,
    ) -> Result<YandexTokens, YandexMailError> {
        let response = self
            .client
            .post(self.token_url.clone())
            .basic_auth(
                &self.config.client_id,
                Some(self.config.client_secret.expose()),
            )
            .form(form)
            .send()
            .await
            .map_err(|_| YandexMailError::Unavailable)?;
        let status = response.status();
        let body = bounded_body(response).await?;
        if status != StatusCode::OK {
            return Err(classify_error(status, &body));
        }
        let token: TokenWire =
            serde_json::from_slice(&body).map_err(|_| YandexMailError::Unavailable)?;
        token.validate(now)
    }

    async fn identity(&self, access: &SecretString) -> Result<YandexIdentity, YandexMailError> {
        let raw_authorization = Zeroizing::new(format!("OAuth {}", access.expose()));
        let mut authorization = header::HeaderValue::from_str(&raw_authorization)
            .map_err(|_| YandexMailError::InvalidIdentity)?;
        authorization.set_sensitive(true);
        let response = self
            .client
            .get(self.userinfo_url.clone())
            .query(&[("format", "json")])
            .header(header::AUTHORIZATION, authorization)
            .send()
            .await
            .map_err(|_| YandexMailError::Unavailable)?;
        let status = response.status();
        if status == StatusCode::UNAUTHORIZED {
            return Err(YandexMailError::ReauthorizationRequired);
        }
        if status != StatusCode::OK {
            return Err(YandexMailError::Unavailable);
        }
        #[derive(Deserialize)]
        struct UserInfo {
            id: String,
            default_email: String,
            client_id: String,
        }
        let body = bounded_body(response).await?;
        let info: UserInfo =
            serde_json::from_slice(&body).map_err(|_| YandexMailError::InvalidIdentity)?;
        if info.client_id != self.config.client_id
            || info.id.is_empty()
            || info.id.len() > 256
            || info.id.chars().any(|c| c.is_control())
        {
            return Err(YandexMailError::InvalidIdentity);
        }
        let email = email_validator::normalize_email(&info.default_email)
            .ok_or(YandexMailError::InvalidIdentity)?
            .into_owned();
        Ok(YandexIdentity {
            subject: info.id,
            email,
        })
    }
}

async fn bounded_body(mut response: Response) -> Result<Zeroizing<Vec<u8>>, YandexMailError> {
    if response
        .content_length()
        .is_some_and(|size| size > MAX_RESPONSE as u64)
    {
        return Err(YandexMailError::Unavailable);
    }
    let mut body = Zeroizing::new(Vec::new());
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| YandexMailError::Unavailable)?
    {
        if chunk.len() > MAX_RESPONSE.saturating_sub(body.len()) {
            return Err(YandexMailError::Unavailable);
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}
fn classify_error(status: StatusCode, body: &[u8]) -> YandexMailError {
    #[derive(Deserialize)]
    struct ProviderError {
        error: String,
    }
    let Ok(error) = serde_json::from_slice::<ProviderError>(body) else {
        return YandexMailError::Unavailable;
    };
    match error.error.as_str() {
        "invalid_grant" => YandexMailError::ReauthorizationRequired,
        "invalid_scope" => YandexMailError::MissingPermissions,
        "unsupported_token_type" => YandexMailError::RevocationUnsupported,
        "invalid_client" | "unauthorized_client" => YandexMailError::InvalidConfiguration,
        _ if status == StatusCode::UNAUTHORIZED => YandexMailError::ReauthorizationRequired,
        _ => YandexMailError::Unavailable,
    }
}

/// A repository-issued refresh lease. It must name the exact current active
/// owner/link/generation and exclude every concurrent refresh across replicas.
pub struct YandexRefreshLease {
    pub lease_id: Uuid,
    pub owner: Uuid,
    pub owner_user_id: String,
    pub link: Uuid,
    pub sync_generation: i64,
    pub generation: i64,
    pub device_id: Uuid,
    pub identity: YandexIdentity,
    pub sealed_refresh: SealedEnvelope,
}

/// Transactional grant persistence port. Implementations must reject stale
/// generations and expired leases, and serialize refresh with disconnect and
/// reconnect. The local process cannot substitute an in-memory lock for this.
#[async_trait::async_trait]
pub trait YandexGrantStore: Send + Sync {
    async fn claim_refresh(
        &self,
        owner: Uuid,
        link: Uuid,
        sync_generation: i64,
        generation: i64,
    ) -> Result<YandexRefreshLease, YandexMailError>;
    /// Commit only if this exact lease/generation is still active, consuming
    /// the lease in the same transaction. An old refresh must never overwrite
    /// a grant after a reconnect or disconnect.
    async fn commit_rotated(
        &self,
        lease: &YandexRefreshLease,
        sealed: SealedEnvelope,
    ) -> Result<(), YandexMailError>;
    /// Release only this lease; if reauth is required, fence that generation.
    async fn release_refresh(
        &self,
        lease: &YandexRefreshLease,
        reauthorization_required: bool,
    ) -> Result<(), YandexMailError>;
}

/// Short-lived backend-only access. The refresh token stays in encrypted storage.
pub struct YandexAccessGrant {
    access: SecretString,
    pub expires_at: DateTime<Utc>,
    pub owner_user_id: String,
    pub link_id: Uuid,
    pub sync_generation: i64,
    pub grant_generation: i64,
    pub identity: YandexIdentity,
}
impl YandexAccessGrant {
    pub fn access_token(&self) -> &SecretString {
        &self.access
    }
}
impl YandexMailFlow {
    /// Acquire a fresh token for a known active link, rotating the encrypted
    /// refresh grant before returning access. The caller must enforce mailbox
    /// access authorization; the repository additionally checks exact ownership.
    pub async fn refresh_for_link<K: Kms>(
        &self,
        store: &impl YandexGrantStore,
        cipher: &YandexGrantCipher<K>,
        owner: Uuid,
        link: Uuid,
        sync_generation: i64,
        generation: i64,
        now: DateTime<Utc>,
    ) -> Result<YandexAccessGrant, YandexMailError> {
        let lease = store
            .claim_refresh(owner, link, sync_generation, generation)
            .await?;
        if lease.owner != owner
            || lease.link != link
            || lease.sync_generation != sync_generation
            || lease.generation != generation
            || lease.owner_user_id.is_empty()
        {
            return Err(YandexMailError::InvalidAttempt);
        }
        let binding = YandexGrantBinding {
            owner,
            link,
            generation,
            device_id: lease.device_id,
            identity: &lease.identity,
        };
        let mut provider_refreshed = false;
        let result = async {
            let previous = cipher.open(&binding, &lease.sealed_refresh).await?;
            let tokens = self
                .refresh_verified(&lease.identity, &previous, now)
                .await?;
            provider_refreshed = true;
            let sealed = cipher.seal(&binding, tokens.refresh_token()).await?;
            store.commit_rotated(&lease, sealed).await?;
            Ok(YandexAccessGrant {
                access: tokens.access,
                expires_at: tokens.expires_at,
                owner_user_id: lease.owner_user_id.clone(),
                link_id: lease.link,
                sync_generation: lease.sync_generation,
                grant_generation: lease.generation,
                identity: lease.identity.clone(),
            })
        }
        .await;
        if let Err(error) = &result {
            // Yandex may have already rotated the old token. A failed
            // seal/commit after success must not silently reuse the old grant.
            let requires_reauth = provider_refreshed
                || matches!(
                    error,
                    YandexMailError::ReauthorizationRequired
                        | YandexMailError::MissingPermissions
                        | YandexMailError::InvalidIdentity
                );
            let _ = store.release_refresh(&lease, requires_reauth).await;
        }
        result
    }
}

/// Immutable identity and grant-generation binding for a saved OAuth refresh
/// token. Hash provider subject/email in KMS context to avoid exposing PII.
pub struct YandexGrantBinding<'a> {
    pub owner: Uuid,
    pub link: Uuid,
    pub generation: i64,
    pub device_id: Uuid,
    pub identity: &'a YandexIdentity,
}

/// Dedicated KMS envelope cipher. A new refresh token is sealed under a fresh
/// data key and the row records the KMS key id, allowing safe key rotation.
pub struct YandexGrantCipher<K> {
    cipher: EnvelopeCipher<K>,
}
impl<K: Kms> YandexGrantCipher<K> {
    pub fn new(kms: K, key: KmsKeyId) -> Self {
        Self {
            cipher: EnvelopeCipher::writer(kms, key),
        }
    }
    /// Seal the server-held PKCE verifier before persisting a pending attempt.
    pub async fn seal_pending(
        &self,
        pending: &PendingYandexMail,
    ) -> Result<SealedEnvelope, YandexMailError> {
        let context = pending_context(
            pending.attempt_id(),
            pending.owner(),
            pending.expires_at(),
            pending.device_id(),
        )?;
        self.cipher
            .seal(
                &context,
                &Plaintext::new(pending.verifier().as_bytes().to_vec()),
            )
            .await
            .map_err(|_| YandexMailError::EncryptionUnavailable)
    }
    /// Open a verifier only for a claimed owner/attempt/expiry/device row.
    pub async fn open_pending(
        &self,
        id: Uuid,
        owner: Uuid,
        exp: i64,
        device: Uuid,
        sealed: &SealedEnvelope,
    ) -> Result<PendingYandexMail, YandexMailError> {
        let context = pending_context(id, owner, exp, device)?;
        let secret = self
            .cipher
            .open(&context, sealed)
            .await
            .map_err(|_| YandexMailError::EncryptionUnavailable)?
            .into_secret_string()
            .map_err(|_| YandexMailError::EncryptionUnavailable)?;
        PendingYandexMail::restore(id, owner, exp, device, secret.expose().to_owned())
    }
    pub async fn seal(
        &self,
        binding: &YandexGrantBinding<'_>,
        refresh: &SecretString,
    ) -> Result<SealedEnvelope, YandexMailError> {
        if !valid_secret(refresh.expose()) {
            return Err(YandexMailError::EncryptionUnavailable);
        }
        let context = grant_context(binding)?;
        self.cipher
            .seal(
                &context,
                &Plaintext::new(refresh.expose().as_bytes().to_vec()),
            )
            .await
            .map_err(|_| YandexMailError::EncryptionUnavailable)
    }
    pub async fn open(
        &self,
        binding: &YandexGrantBinding<'_>,
        sealed: &SealedEnvelope,
    ) -> Result<SecretString, YandexMailError> {
        let context = grant_context(binding)?;
        self.cipher
            .open(&context, sealed)
            .await
            .map_err(|_| YandexMailError::EncryptionUnavailable)?
            .into_secret_string()
            .map_err(|_| YandexMailError::EncryptionUnavailable)
    }
}
fn pending_context(
    id: Uuid,
    owner: Uuid,
    exp: i64,
    device: Uuid,
) -> Result<EncryptionContext, YandexMailError> {
    if id.is_nil() || owner.is_nil() || device.is_nil() || exp <= 0 {
        return Err(YandexMailError::EncryptionUnavailable);
    }
    let id = id.to_string();
    let owner = owner.to_string();
    let expiry = exp.to_string();
    let device = device.to_string();
    EncryptionContext::new(
        Purpose::new("yandex-mail-pkce-verifier"),
        SchemeVersion::new(1),
        &[
            (ContextKey::new("attempt-id"), &id),
            (ContextKey::new("owner-id"), &owner),
            (ContextKey::new("expires-at"), &expiry),
            (ContextKey::new("device-id"), &device),
        ],
    )
    .map_err(|_| YandexMailError::EncryptionUnavailable)
}
fn grant_context(binding: &YandexGrantBinding<'_>) -> Result<EncryptionContext, YandexMailError> {
    if binding.owner.is_nil()
        || binding.link.is_nil()
        || binding.device_id.is_nil()
        || binding.generation <= 0
        || binding.identity.subject.is_empty()
    {
        return Err(YandexMailError::EncryptionUnavailable);
    }
    let owner = binding.owner.to_string();
    let link = binding.link.to_string();
    let generation = binding.generation.to_string();
    let device = binding.device_id.to_string();
    let subject = format!("{:x}", Sha256::digest(binding.identity.subject.as_bytes()));
    let email = format!("{:x}", Sha256::digest(binding.identity.email.as_bytes()));
    EncryptionContext::new(
        Purpose::new("yandex-mail-refresh-grant"),
        SchemeVersion::new(1),
        &[
            (ContextKey::new("owner-id"), &owner),
            (ContextKey::new("link-id"), &link),
            (ContextKey::new("grant-generation"), &generation),
            (ContextKey::new("device-id"), &device),
            (ContextKey::new("subject-sha256"), &subject),
            (ContextKey::new("mailbox-sha256"), &email),
        ],
    )
    .map_err(|_| YandexMailError::EncryptionUnavailable)
}

#[cfg(test)]
mod test;
