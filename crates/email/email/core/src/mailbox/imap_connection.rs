//! IMAP connection at any address the actor has credentials for, and
//! retry-safe promotion into durable streams. A link is private to its actor.

use imap_engine_core::models::{
    Binding, ConnectRequest, Discovery, DiscoverySteer, Login, Verification, VerifyRequest,
};
use rox_user_id::{
    cowlike::ArcCowStr,
    email::{Email, EmailStr, ReadEmailParts},
    user_id::RoxUserIdStr,
};
use std::future::Future;
use uuid::Uuid;

/// Public input never carries an owner identity or a credential binding.
#[derive(serde::Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ImapConnectRequest {
    /// One id retained when retrying a connect request after a lost response.
    pub request_id: Uuid,
    /// Required by a reconnect surface to reject stale settings dialogs.
    pub link_id: Option<Uuid>,
    /// Mailbox address; a reconnect must repeat its link's address.
    #[schema(value_type = String, format = Email)]
    pub email_address: EmailStr<'static>,
    /// IMAP login.
    pub imap: Login,
    /// SMTP login.
    pub smtp: Login,
    /// Endpoints the user explicitly approved before credentials leave Macro.
    pub confirmed_hosts: Vec<String>,
    /// Name for the From header of outgoing mail. Absent or blank leaves a
    /// reconnected link's saved name as it is.
    #[serde(
        default,
        deserialize_with = "crate::models::sender_name::deserialize_optional"
    )]
    #[schema(value_type = Option<String>)]
    pub display_name: Option<crate::models::SenderDisplayName>,
}

/// Discovery for a typed address; it is never stored.
#[derive(serde::Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ImapDiscoverRequest {
    #[schema(value_type = String, format = Email)]
    pub email_address: EmailStr<'static>,
}

/// A durable promotion attempt has no plaintext credentials.
#[derive(Clone)]
pub struct ImapConnectionAttempt {
    pub id: Uuid,
    pub owner: RoxUserIdStr<'static>,
    pub credential_owner: String,
    pub email: EmailStr<'static>,
    pub verification_id: Uuid,
    pub binding: Binding,
    pub expected_generation: Option<i64>,
    pub completed: bool,
}

/// A nonce fences one promotion across the interactive and recovery paths.
#[derive(Clone)]
pub struct ImapConnectionLease {
    pub attempt: ImapConnectionAttempt,
    pub nonce: Uuid,
    /// Database age at acquisition, used for bounded retry policy.
    pub age: chrono::Duration,
}

/// Recovery yields after a full bounded cycle, or waits when no attempt is due.
#[derive(Debug, PartialEq, Eq)]
pub enum ConnectionRecoveryTick {
    Idle,
    Progress,
}

#[derive(Debug, thiserror::Error)]
pub enum ImapConnectionError {
    #[error("Use a personal Rox session to connect this mailbox")]
    PersonRequired,
    #[error("IMAP connections are not enabled")]
    Disabled,
    #[error("Verify this email address in Rox before connecting its mailbox")]
    AddressUnverified,
    #[error("This address is already connected through a different provider")]
    ProviderConflict,
    #[error("The inbox changed while connecting; retry")]
    Changed,
    #[error("A professional subscription is required to connect another inbox")]
    PaymentRequired,
    #[error("IMAP connection storage is temporarily unavailable")]
    Unavailable,
    #[error(transparent)]
    Provider(#[from] imap_engine_core::models::Error),
}

/// Persistence keeps account promotion replayable across a process crash.
pub trait ImapConnectionRepository: Send + Sync + 'static {
    fn attempt(
        &self,
        actor: &RoxUserIdStr<'_>,
        request: Uuid,
    ) -> impl Future<Output = Result<Option<ImapConnectionAttempt>, ImapConnectionError>> + Send;
    /// Reject an inadmissible new attempt before contacting the mail provider,
    /// considering only links the actor owns or can access. Returns the address
    /// to verify: a reconnect's stored address, else the requested one.
    /// The reservation repeats these checks under its locks.
    fn preflight(
        &self,
        actor: &RoxUserIdStr<'_>,
        input: &ImapConnectRequest,
    ) -> impl Future<Output = Result<EmailStr<'static>, ImapConnectionError>> + Send;
    fn reserve(
        &self,
        actor: &RoxUserIdStr<'_>,
        credential_owner: &str,
        input: &ImapConnectRequest,
        email: &EmailStr<'static>,
        verification: &Verification,
    ) -> impl Future<Output = Result<ImapConnectionAttempt, ImapConnectionError>> + Send;
    /// Reserve an already verified provider grant only after its owner proves
    /// possession of the completion token returned to the consenting browser.
    fn reserve_yandex(
        &self,
        _actor: &RoxUserIdStr<'_>,
        _credential_owner: &str,
        _request: Uuid,
        _completion: &crate::inbox_link_completion::LinkCompletionToken,
    ) -> impl Future<Output = Result<ImapConnectionAttempt, ImapConnectionError>> + Send {
        async { Err(ImapConnectionError::Disabled) }
    }
    /// Prevent password retry from consuming an OAuth reservation.
    fn is_yandex_attempt(
        &self,
        _actor: &RoxUserIdStr<'_>,
        _request: Uuid,
    ) -> impl Future<Output = Result<bool, ImapConnectionError>> + Send {
        async { Ok(false) }
    }
    /// Interactive retries acquire the same lease as background recovery.
    fn lease(
        &self,
        attempt: &ImapConnectionAttempt,
    ) -> impl Future<Output = Result<ImapConnectionLease, ImapConnectionError>> + Send;
    /// Claim only one due attempt; no connection survives this call.
    fn claim_pending(
        &self,
    ) -> impl Future<Output = Result<Option<ImapConnectionLease>, ImapConnectionError>> + Send;
    /// Schedule a failed attempt and release its nonce under the live lease fence.
    fn defer(
        &self,
        lease: &ImapConnectionLease,
        delay: chrono::Duration,
    ) -> impl Future<Output = Result<(), ImapConnectionError>> + Send;
    /// Link identity, binding, import stream and completion receipt commit together.
    fn activate(
        &self,
        lease: &ImapConnectionLease,
    ) -> impl Future<Output = Result<Uuid, ImapConnectionError>> + Send;
    fn abandon(
        &self,
        lease: &ImapConnectionLease,
    ) -> impl Future<Output = Result<(), ImapConnectionError>> + Send;
    /// The address the actor's account signs in with.
    fn account_address(
        &self,
        actor: &RoxUserIdStr<'_>,
    ) -> impl Future<Output = Result<EmailStr<'static>, ImapConnectionError>> + Send;
    /// Whether the actor owns or can access a link at `address`.
    fn owned_address_is_connected(
        &self,
        actor: &RoxUserIdStr<'_>,
        address: &EmailStr<'_>,
    ) -> impl Future<Output = Result<bool, ImapConnectionError>> + Send;
}

pub trait ImapConnectionGateway: Send + Sync + 'static {
    /// Passive catalog/domain-only MX hint; never run address-bearing autoconfig.
    fn provider_hint(
        &self,
        email: &Email<ArcCowStr<'_>>,
    ) -> impl Future<Output = Result<Discovery, ImapConnectionError>> + Send;
    /// Admitted per actor: any domain may be typed.
    fn discover(
        &self,
        actor: &RoxUserIdStr<'_>,
        email: &Email<ArcCowStr<'_>>,
    ) -> impl Future<Output = Result<Discovery, ImapConnectionError>> + Send;
    fn verify(
        &self,
        request: &VerifyRequest,
    ) -> impl Future<Output = Result<Verification, ImapConnectionError>> + Send;
    /// Trusted OAuth verifier, not exposed by the password API.
    fn verify_yandex(
        &self,
        _reference: imap_engine_core::oauth_credentials::OAuthGrantReference,
        _access: &imap_engine_core::models::Secret,
        _expires_at: chrono::DateTime<chrono::Utc>,
    ) -> impl Future<Output = Result<Verification, ImapConnectionError>> + Send {
        async { Err(ImapConnectionError::Disabled) }
    }
    fn connect(
        &self,
        link: Uuid,
        request: &ConnectRequest,
    ) -> impl Future<Output = Result<Binding, ImapConnectionError>> + Send;
}

/// Optional operator-controlled pilot enrollment for exact authenticated Rox identities.
/// This only admits enrollment; mailbox ownership, entitlement and provider checks
/// remain in the connection service. An empty pilot preserves the remote flag.
#[derive(Clone, Default)]
pub struct ImapEnrollmentPolicy {
    allowed: std::collections::HashSet<String>,
}

/// Invalid configuration is rejected without echoing any identity or value.
#[derive(Debug, thiserror::Error)]
#[error("IMAP_ENROLLMENT_ALLOWLIST must be a JSON array of exact canonical Rox user IDs")]
pub struct InvalidImapEnrollmentAllowlist;

impl ImapEnrollmentPolicy {
    /// Parse once at startup. Unset means no pilot; malformed values fail closed.
    pub fn from_config(raw: Option<&str>) -> Result<Self, InvalidImapEnrollmentAllowlist> {
        let Some(raw) = raw else {
            return Ok(Self::default());
        };
        let entries: Vec<String> =
            serde_json::from_str(raw).map_err(|_| InvalidImapEnrollmentAllowlist)?;
        let mut allowed = std::collections::HashSet::new();
        for entry in entries {
            let parsed =
                RoxUserIdStr::parse_from_str(&entry).map_err(|_| InvalidImapEnrollmentAllowlist)?;
            if parsed.as_ref() != entry.as_str() {
                return Err(InvalidImapEnrollmentAllowlist);
            }
            allowed.insert(entry);
        }
        Ok(Self { allowed })
    }

    /// The existing flag OR an explicitly enrolled pilot actor. A missing or
    /// failed flag evaluation cannot admit an actor outside the pilot.
    pub async fn enabled(
        &self,
        flags: Option<&impl feature_flags_core::FeatureFlags>,
        actor: &RoxUserIdStr<'_>,
    ) -> bool {
        if self.allowed.contains::<str>(actor.as_ref()) {
            return true;
        }
        let Some(flags) = flags else { return false };
        flags
            .load(actor)
            .await
            .inspect_err(|_| tracing::warn!("IMAP enrollment flag unavailable"))
            .is_ok_and(|snapshot| {
                snapshot.is_enabled(feature_flags_core::flags::ENABLE_IMAP_CONNECTIONS)
            })
    }
}

pub trait ImapConnectionEnrollment: Send + Sync + 'static {
    fn enabled(&self, actor: &RoxUserIdStr<'_>) -> impl Future<Output = bool> + Send;
}

/// Provider offered using a catalog entry or a domain-only DNS hint.
#[derive(serde::Serialize, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ImapConnectionOffer {
    None,
    Gmail,
    Outlook,
    Imap,
}

pub struct ImapConnectionService<R, G, F> {
    pub repository: R,
    pub gateway: G,
    pub enrollment: F,
}

/// A forwarding alias, not a mailbox anyone can log in to.
fn is_private_relay<T: ReadEmailParts>(email: &T) -> bool {
    email
        .domain_part()
        .eq_ignore_ascii_case("privaterelay.appleid.com")
}

impl<R: ImapConnectionRepository, G: ImapConnectionGateway, F: ImapConnectionEnrollment>
    ImapConnectionService<R, G, F>
{
    /// The actor's sign-in address and what to offer for it. Offering the
    /// address does not infer access from mail-server auth.
    pub async fn suggestion(
        &self,
        actor: &RoxUserIdStr<'_>,
    ) -> Result<(EmailStr<'static>, ImapConnectionOffer), ImapConnectionError> {
        let address = self.repository.account_address(actor).await?;
        let offer = self.offer(actor, &address).await?;
        Ok((address, offer))
    }

    async fn offer(
        &self,
        actor: &RoxUserIdStr<'_>,
        address: &EmailStr<'static>,
    ) -> Result<ImapConnectionOffer, ImapConnectionError> {
        if !self.enrollment.enabled(actor).await
            || is_private_relay(&address.0)
            || self
                .repository
                .owned_address_is_connected(actor, address)
                .await?
        {
            return Ok(ImapConnectionOffer::None);
        }
        // A passive visit may resolve a domain, but never disclose the address
        // to an autoconfig server. Known OAuth or non-mailbox providers steer
        // explicitly; any other verified address with enrollment enabled is
        // offered IMAP setup, where explicit discovery can probe its servers.
        let Ok(discovery) = self.gateway.provider_hint(&address.0).await else {
            return Ok(ImapConnectionOffer::None);
        };
        Ok(match discovery.steer {
            Some(DiscoverySteer::Gmail) => ImapConnectionOffer::Gmail,
            Some(DiscoverySteer::Outlook) => ImapConnectionOffer::Outlook,
            Some(DiscoverySteer::NoMailbox) => ImapConnectionOffer::None,
            None => ImapConnectionOffer::Imap,
        })
    }
    pub async fn discover(
        &self,
        actor: &RoxUserIdStr<'_>,
        input: &ImapDiscoverRequest,
    ) -> Result<Discovery, ImapConnectionError> {
        if !self.enrollment.enabled(actor).await {
            return Err(ImapConnectionError::Disabled);
        }
        if is_private_relay(&input.email_address.0) {
            return Err(ImapConnectionError::AddressUnverified);
        }
        self.gateway.discover(actor, &input.email_address.0).await
    }
    #[tracing::instrument(skip_all, fields(connection.request_id = %input.request_id), err)]
    pub async fn connect(
        &self,
        actor: RoxUserIdStr<'static>,
        credential_owner: &str,
        input: ImapConnectRequest,
    ) -> Result<Uuid, ImapConnectionError> {
        if !self.enrollment.enabled(&actor).await {
            return Err(ImapConnectionError::Disabled);
        }
        if is_private_relay(&input.email_address.0) {
            return Err(ImapConnectionError::AddressUnverified);
        }
        let attempt = match self.repository.attempt(&actor, input.request_id).await? {
            Some(attempt) => {
                if input
                    .link_id
                    .is_some_and(|link| link != attempt.binding.link_id)
                    || !attempt
                        .email
                        .0
                        .as_ref()
                        .eq_ignore_ascii_case(input.email_address.0.as_ref())
                {
                    return Err(ImapConnectionError::Changed);
                }
                attempt
            }
            None => {
                let email = self.repository.preflight(&actor, &input).await?;
                let verification = self
                    .gateway
                    .verify(&VerifyRequest {
                        user_id: actor.to_string(),
                        email: email.clone(),
                        imap: input.imap.clone(),
                        smtp: input.smtp.clone(),
                        confirmed_hosts: input.confirmed_hosts.clone(),
                    })
                    .await?;
                self.repository
                    .reserve(&actor, credential_owner, &input, &email, &verification)
                    .await?
            }
        };
        if self
            .repository
            .is_yandex_attempt(&actor, input.request_id)
            .await?
        {
            return Err(ImapConnectionError::Changed);
        }
        if attempt.completed {
            return Ok(attempt.binding.link_id);
        }
        let lease = match self.repository.lease(&attempt).await {
            Ok(lease) => lease,
            Err(ImapConnectionError::Changed) => {
                // A worker may finish or hold this attempt after our first read.
                // Return its durable receipt, or a retryable contention outcome;
                // neither case permits another credential probe or promotion.
                return match self.repository.attempt(&actor, input.request_id).await? {
                    Some(current) if current.completed => Ok(current.binding.link_id),
                    Some(_) => Err(imap_engine_core::models::Error::AccountBusy.into()),
                    None => Err(ImapConnectionError::Changed),
                };
            }
            Err(error) => return Err(error),
        };
        self.finish_promotion(&lease).await
    }
    /// Internal mTLS callback-only verification of the signed candidate.
    pub async fn verify_yandex(
        &self,
        actor: &RoxUserIdStr<'_>,
        reference: imap_engine_core::oauth_credentials::OAuthGrantReference,
        access: &imap_engine_core::models::Secret,
        expires_at: chrono::DateTime<chrono::Utc>,
    ) -> Result<Verification, ImapConnectionError> {
        if !self.enrollment.enabled(actor).await || reference.owner_user_id != actor.as_ref() {
            return Err(ImapConnectionError::Disabled);
        }
        self.gateway
            .verify_yandex(reference, access, expires_at)
            .await
    }
    /// Consent completion follows the existing durable engine promotion and
    /// recovery lifecycle; it never constructs or verifies a password login.
    pub async fn finish_yandex(
        &self,
        actor: RoxUserIdStr<'static>,
        credential_owner: &str,
        request: Uuid,
        completion: &crate::inbox_link_completion::LinkCompletionToken,
    ) -> Result<Uuid, ImapConnectionError> {
        if !self.enrollment.enabled(&actor).await {
            return Err(ImapConnectionError::Disabled);
        }
        let attempt = self
            .repository
            .reserve_yandex(&actor, credential_owner, request, completion)
            .await?;
        if attempt.completed {
            return Ok(attempt.binding.link_id);
        }
        let lease = match self.repository.lease(&attempt).await {
            Ok(lease) => lease,
            Err(ImapConnectionError::Changed) => {
                return match self.repository.attempt(&actor, request).await? {
                    Some(current) if current.completed => Ok(current.binding.link_id),
                    Some(_) => Err(imap_engine_core::models::Error::AccountBusy.into()),
                    None => Err(ImapConnectionError::Changed),
                };
            }
            Err(error) => return Err(error),
        };
        self.finish_promotion(&lease).await
    }
    async fn promote(&self, lease: &ImapConnectionLease) -> Result<Uuid, ImapConnectionError> {
        let attempt = &lease.attempt;
        let bound = self
            .gateway
            .connect(
                attempt.binding.link_id,
                &ConnectRequest {
                    verification_id: attempt.verification_id,
                    owner_user_id: attempt.owner.to_string(),
                    sync_generation: attempt.binding.sync_generation,
                    grant_generation: attempt.binding.grant_generation,
                },
            )
            .await?;
        if bound.link_id != attempt.binding.link_id
            || bound.sync_generation != attempt.binding.sync_generation
            || bound.grant_generation != attempt.binding.grant_generation
        {
            return Err(ImapConnectionError::Changed);
        }
        self.repository.activate(lease).await
    }
    /// A crash after engine promotion resumes the same binding, never a new login.
    pub async fn recover_once(&self) -> Result<ConnectionRecoveryTick, ImapConnectionError> {
        for _ in 0..32 {
            let Some(lease) = self.repository.claim_pending().await? else {
                return Ok(ConnectionRecoveryTick::Idle);
            };
            // An individual provider failure is settled and never stops the cycle.
            if let Err(error) = self.finish_promotion(&lease).await {
                tracing::warn!(request_id = %lease.attempt.id, error = %error,
                    "IMAP connection recovery attempt did not complete");
            }
        }
        Ok(ConnectionRecoveryTick::Progress)
    }

    #[tracing::instrument(skip_all, name = "email.imap.connection.promote", fields(
        connection.request_id = %lease.attempt.id,
        connection.expired = tracing::field::Empty,
    ), err)]
    async fn finish_promotion(
        &self,
        lease: &ImapConnectionLease,
    ) -> Result<Uuid, ImapConnectionError> {
        if lease.attempt.completed {
            return Ok(lease.attempt.binding.link_id);
        }
        let expired = lease.age >= chrono::Duration::hours(24);
        tracing::Span::current().record("connection.expired", expired);
        // A proven OAuth reservation may already have promoted the engine.
        // Its consumed verification receipt is replayable beyond browser expiry
        // and the usual attempt age; only a terminal outcome can abandon it.
        if expired
            && !self
                .repository
                .is_yandex_attempt(&lease.attempt.owner, lease.attempt.id)
                .await?
        {
            self.repository.abandon(lease).await?;
            tracing::warn!(
                reason = "attempt_age_limit",
                "IMAP connection attempt expired"
            );
            return Err(ImapConnectionError::Changed);
        }
        let result = self.promote(lease).await;
        if let Err(error) = &result {
            use imap_engine_core::models::Error;
            if matches!(
                error,
                ImapConnectionError::Changed
                    | ImapConnectionError::Provider(
                        Error::NotFound
                            | Error::Invalid
                            | Error::Forbidden
                            | Error::CredentialsRejected
                    )
            ) {
                self.repository.abandon(lease).await?;
            } else {
                let delay = (lease.age / 4)
                    .clamp(chrono::Duration::minutes(1), chrono::Duration::minutes(30));
                self.repository.defer(lease, delay).await?;
            }
        }
        result
    }
}

#[cfg(test)]
mod test;
