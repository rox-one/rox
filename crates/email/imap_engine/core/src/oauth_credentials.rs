//! Internal credential documents and a fresh OAuth authentication boundary.
//!
//! The public password login and existing KMS document remain unchanged.
//! OAuth references contain no tokens; the authentication service owns the grant.

use crate::{
    models::{Binding, Credentials, Endpoint, Error, Login, Secret, TlsMode},
    server_features::ServerFeatures,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

/// Closed provider identity for a stored grant. Adding a provider requires a
/// deliberate endpoint and authentication-policy implementation.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OAuthProvider {
    /// Yandex IMAP and SMTP XOAUTH2.
    Yandex,
}

/// The exact owner, mailbox generations and provider identity of a durable grant.
/// Created only by the verified server-side flow, not by public password input.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OAuthGrantReference {
    /// Canonical ROX user identifier, not a provider subject or auth UUID.
    pub owner_user_id: String,
    /// Exact mailbox link and its distinct sync and grant generations.
    pub binding: Binding,
    /// Closed provider identity.
    pub provider: OAuthProvider,
    /// Stable provider subject verified by the authorization callback.
    pub provider_subject: String,
    /// Provider-verified mailbox address; may be a custom-domain address.
    pub provider_email: String,
}

impl std::fmt::Debug for OAuthGrantReference {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("OAuthGrantReference([REDACTED])")
    }
}

impl OAuthGrantReference {
    /// Derive the only allowed TLS endpoint for the chosen protocol. Never use
    /// discovery, stored caller-supplied hosts or a password fallback.
    pub fn endpoint(&self, imap: bool) -> Endpoint {
        let (host, port) = match (self.provider, imap) {
            (OAuthProvider::Yandex, true) => ("imap.yandex.com", 993),
            (OAuthProvider::Yandex, false) => ("smtp.yandex.com", 465),
        };
        Endpoint {
            host: host.into(),
            port,
            tls: TlsMode::Implicit,
            username: self.provider_email.clone(),
        }
    }

    /// Check the exact current engine owner and both generations before looking
    /// up any grant. The resolver must independently re-authorize the same scope.
    pub fn authorize(&self, owner: &str, binding: Binding) -> Result<(), Error> {
        if self.owner_user_id != owner || self.binding != binding {
            return Err(Error::Forbidden);
        }
        if owner.is_empty()
            || self.provider_subject.is_empty()
            || self.provider_subject.chars().any(char::is_control)
            || self.provider_email.is_empty()
            || self
                .provider_email
                .chars()
                .any(|c| c.is_control() || c.is_whitespace())
            || !self.provider_email.contains('@')
        {
            return Err(Error::Invalid);
        }
        Ok(())
    }

    /// Fetch one access token for a NEW authentication. Do not retain it in a
    /// folder reader or pool; reconnect must call this method again. No resolver
    /// means no OAuth support, never a password attempt.
    pub async fn fresh_access(
        &self,
        resolver: Option<&dyn OAuthAccessResolver>,
        owner: &str,
        binding: Binding,
    ) -> Result<Secret, Error> {
        self.authorize(owner, binding)?;
        let grant = resolver
            .ok_or(Error::CredentialsUnavailable)?
            .resolve(self)
            .await?;
        if grant.reference != *self {
            return Err(Error::Forbidden);
        }
        if grant.expires_at <= Utc::now() {
            return Err(Error::CredentialsUnavailable);
        }
        if grant.access_token.0.is_empty()
            || grant.access_token.0.len() > 4096
            || !grant.access_token.0.bytes().all(|b| b.is_ascii_graphic())
        {
            return Err(Error::CredentialsUnavailable);
        }
        Ok(grant.access_token)
    }
}

/// Ephemeral access result. Not Serialize, Deserialize or Clone; bearer token
/// memory is zeroized by Secret. The returned reference must come from the
/// independently authorized active grant, not be echoed from request values.
#[derive(Debug)]
pub struct ResolvedOAuthAccess {
    /// Identity of the actual active grant.
    pub reference: OAuthGrantReference,
    /// Access token for this authentication only.
    pub access_token: Secret,
    /// Provider expiry, not a caller estimate.
    pub expires_at: DateTime<Utc>,
}

/// Auth-service port. It must fence owner, exact link and both generations
/// against current email-domain state, map canonical owner to auth UUID and
/// claim/refresh the exact grant generation atomically. Rotating refresh
/// tokens and distributed single-flight live exclusively in authentication.
#[async_trait::async_trait]
pub trait OAuthAccessResolver: Send + Sync {
    /// Resolve a current grant or return a closed error class. A confirmed
    /// provider refusal is CredentialsRejected; transport/lease/temporary
    /// network errors are unavailable, not permanent reauthentication.
    async fn resolve(&self, reference: &OAuthGrantReference) -> Result<ResolvedOAuthAccess, Error>;
}

/// A separate, versioned OAuth credential document. The legacy password
/// ciphertext remains the exact original Credentials JSON. Neither type
/// deserializes as the other: a grant document contains no Login/password.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "credentialMode", rename_all = "snake_case", deny_unknown_fields)]
pub enum OAuthCredentialDocument {
    /// Version 1 of the reference-only document.
    YandexV1 {
        /// Independently verified provider grant reference.
        grant: OAuthGrantReference,
        /// Capabilities captured by the authenticated verification probe.
        #[serde(default)]
        features: Option<ServerFeatures>,
    },
}

/// In-memory discrimination of existing password ciphertext vs new OAuth
/// reference ciphertext. The explicit OAuth discriminator must be examined
/// before attempting a legacy parse; malformed OAuth never falls back.
#[derive(Debug)]
pub enum StoredCredentials {
    /// Existing password document, unchanged.
    Password(Box<Credentials>),
    /// Reference-only OAuth document.
    OAuth(OAuthCredentialDocument),
}

impl StoredCredentials {
    /// Encode runtime credentials without writing OAuth tokens or placeholder
    /// password fields. Legacy documents retain their original JSON layout.
    pub fn encode_runtime(value: &Credentials) -> Result<zeroize::Zeroizing<Vec<u8>>, Error> {
        match &value.oauth_grant {
            None => serde_json::to_vec(value)
                .map(zeroize::Zeroizing::new)
                .map_err(|_| Error::Invalid),
            Some(grant) => {
                value.authorize_oauth(&value.user_id, grant.binding)?;
                Self::OAuth(OAuthCredentialDocument::YandexV1 {
                    grant: grant.clone(),
                    features: value.features.clone(),
                })
                .encode()
            }
        }
    }

    /// Materialize only endpoint metadata and the reference; OAuth placeholder
    /// passwords remain empty and must never be used for authentication.
    pub fn into_runtime(self) -> Result<Credentials, Error> {
        match self {
            Self::Password(value) => {
                if value.oauth_grant.is_some() {
                    return Err(Error::CredentialsUnreadable);
                }
                Ok(*value)
            }
            Self::OAuth(OAuthCredentialDocument::YandexV1 { grant, features }) => {
                Credentials::from_oauth_grant(grant, features)
            }
        }
    }

    /// Serialize in the original format for password credentials, or the
    /// explicit reference-only format for OAuth.
    pub fn encode(&self) -> Result<zeroize::Zeroizing<Vec<u8>>, Error> {
        let bytes = match self {
            Self::Password(value) if value.oauth_grant.is_some() => return Err(Error::Invalid),
            Self::Password(value) => serde_json::to_vec(value),
            Self::OAuth(value) => serde_json::to_vec(value),
        };
        bytes
            .map(zeroize::Zeroizing::new)
            .map_err(|_| Error::Invalid)
    }

    /// Decode without constructing a generic JSON Value containing another
    /// copy of a password. Read only discriminator presence and deserialize exactly
    /// one selected format from the original zeroized plaintext.
    pub fn decode(bytes: &[u8]) -> Result<Self, Error> {
        fn present<'de, D: serde::Deserializer<'de>>(value: D) -> Result<bool, D::Error> {
            serde::de::IgnoredAny::deserialize(value).map(|_| true)
        }
        #[derive(Deserialize)]
        struct Discriminator {
            #[serde(rename = "credentialMode", default, deserialize_with = "present")]
            credential_mode: bool,
        }
        let discriminator: Discriminator =
            serde_json::from_slice(bytes).map_err(|_| Error::CredentialsUnreadable)?;
        if discriminator.credential_mode {
            serde_json::from_slice(bytes)
                .map(Self::OAuth)
                .map_err(|_| Error::CredentialsUnreadable)
        } else {
            serde_json::from_slice(bytes)
                .map(Self::Password)
                .map_err(|_| Error::CredentialsUnreadable)
        }
    }
}

fn matches_endpoint(left: &Endpoint, right: &Endpoint) -> bool {
    left.host == right.host
        && left.port == right.port
        && left.tls == right.tls
        && left.username == right.username
}

impl Credentials {
    /// Create internal OAuth runtime credentials from an already verified
    /// reference. Password placeholders are not serialized into the OAuth
    /// credential document and are never selected in the transport.
    pub fn from_oauth_grant(
        grant: OAuthGrantReference,
        features: Option<ServerFeatures>,
    ) -> Result<Self, Error> {
        grant.authorize(&grant.owner_user_id, grant.binding)?;
        let login = |imap| Login {
            endpoint: grant.endpoint(imap),
            password: Secret(String::new()),
        };
        Ok(Self {
            user_id: grant.owner_user_id.clone(),
            email: grant.provider_email.clone(),
            binding: Some(grant.binding),
            imap: login(true),
            smtp: login(false),
            oauth_grant: Some(grant),
            features,
        })
    }

    /// For an OAuth document, compare the independently authorized current
    /// binding and owner to its sealed identity; password behavior is unchanged.
    pub fn authorize_oauth(&self, owner: &str, binding: Binding) -> Result<(), Error> {
        if let Some(grant) = &self.oauth_grant {
            grant.authorize(owner, binding)?;
            if self.user_id != owner
                || self.binding != Some(binding)
                || self.email != grant.provider_email
                || !matches_endpoint(&self.imap.endpoint, &grant.endpoint(true))
                || !matches_endpoint(&self.smtp.endpoint, &grant.endpoint(false))
                || !self.imap.password.0.is_empty()
                || !self.smtp.password.0.is_empty()
            {
                return Err(Error::Forbidden);
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{GrantGeneration, SyncGeneration};
    use chrono::Duration;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use uuid::Uuid;

    fn reference() -> OAuthGrantReference {
        OAuthGrantReference {
            owner_user_id: "rox|owner@example.com".into(),
            binding: Binding {
                link_id: Uuid::nil(),
                sync_generation: SyncGeneration::new(4),
                grant_generation: GrantGeneration::new(2),
            },
            provider: OAuthProvider::Yandex,
            provider_subject: "verified-subject".into(),
            provider_email: "mailbox@custom.example".into(),
        }
    }

    struct Resolver {
        calls: AtomicUsize,
        response: OAuthGrantReference,
        expired: bool,
    }

    #[async_trait::async_trait]
    impl OAuthAccessResolver for Resolver {
        async fn resolve(&self, _: &OAuthGrantReference) -> Result<ResolvedOAuthAccess, Error> {
            let count = self.calls.fetch_add(1, Ordering::SeqCst);
            Ok(ResolvedOAuthAccess {
                reference: self.response.clone(),
                access_token: Secret(format!("synthetic-token-{count}")),
                expires_at: Utc::now()
                    + if self.expired {
                        Duration::minutes(-1)
                    } else {
                        Duration::minutes(10)
                    },
            })
        }
    }

    #[test]
    fn legacy_password_ciphertext_round_trips_without_format_change() {
        let reference = reference();
        let password = Credentials {
            oauth_grant: None,
            user_id: reference.owner_user_id.clone(),
            email: reference.provider_email.clone(),
            binding: Some(reference.binding),
            features: None,
            imap: Login {
                endpoint: reference.endpoint(true),
                password: Secret("test-imap".into()),
            },
            smtp: Login {
                endpoint: reference.endpoint(false),
                password: Secret("test-smtp".into()),
            },
        };
        let legacy = serde_json::to_vec(&password).unwrap();
        let decoded = StoredCredentials::decode(&legacy).unwrap();
        assert!(matches!(&decoded, StoredCredentials::Password(_)));
        assert_eq!(decoded.encode().unwrap().as_slice(), legacy.as_slice());
        let runtime = decoded.into_runtime().unwrap();
        assert_eq!(
            StoredCredentials::encode_runtime(&runtime)
                .unwrap()
                .as_slice(),
            legacy.as_slice()
        );
        let mut malformed: serde_json::Value = serde_json::from_slice(&legacy).unwrap();
        for discriminator in [serde_json::Value::Null, serde_json::json!("future_mode")] {
            malformed["credentialMode"] = discriminator;
            assert!(matches!(
                StoredCredentials::decode(&serde_json::to_vec(&malformed).unwrap()),
                Err(Error::CredentialsUnreadable)
            ));
        }
    }

    #[test]
    fn oauth_document_is_reference_only_and_provider_hosts_are_fixed() {
        let reference = reference();
        let document = StoredCredentials::OAuth(OAuthCredentialDocument::YandexV1 {
            grant: reference.clone(),
            features: None,
        });
        let bytes = document.encode().unwrap();
        let encoded = std::str::from_utf8(&bytes).unwrap();
        assert!(!encoded.contains("password"));
        assert!(!encoded.contains("accessToken"));
        assert!(!encoded.contains("refreshToken"));
        assert!(serde_json::from_slice::<Credentials>(&bytes).is_err());
        let StoredCredentials::OAuth(OAuthCredentialDocument::YandexV1 { grant, .. }) =
            StoredCredentials::decode(&bytes).unwrap()
        else {
            panic!("wrong document mode")
        };
        assert_eq!(grant, reference);
        let imap = grant.endpoint(true);
        assert_eq!(
            (imap.host.as_str(), imap.port, imap.tls),
            ("imap.yandex.com", 993, TlsMode::Implicit)
        );
        let smtp = grant.endpoint(false);
        assert_eq!(
            (smtp.host.as_str(), smtp.port, smtp.tls),
            ("smtp.yandex.com", 465, TlsMode::Implicit)
        );
        assert_eq!(imap.username, "mailbox@custom.example");
        assert!(!format!("{grant:?}").contains("mailbox@"));
    }

    #[tokio::test]
    async fn each_new_auth_gets_a_fresh_token_and_scope_is_fenced() {
        let reference = reference();
        let resolver = Resolver {
            calls: AtomicUsize::new(0),
            response: reference.clone(),
            expired: false,
        };
        let owner = &reference.owner_user_id;
        let binding = reference.binding;
        let first = reference
            .fresh_access(Some(&resolver), owner, binding)
            .await
            .unwrap();
        let second = reference
            .fresh_access(Some(&resolver), owner, binding)
            .await
            .unwrap();
        assert_ne!(first.0, second.0);
        assert_eq!(format!("{first:?}"), "[REDACTED]");
        for wrong in [
            Binding {
                sync_generation: SyncGeneration::new(5),
                ..binding
            },
            Binding {
                grant_generation: GrantGeneration::new(3),
                ..binding
            },
            Binding {
                link_id: Uuid::from_u128(1),
                ..binding
            },
        ] {
            assert!(matches!(
                reference.fresh_access(Some(&resolver), owner, wrong).await,
                Err(Error::Forbidden)
            ));
        }
        assert!(matches!(
            reference
                .fresh_access(Some(&resolver), "other-owner", binding)
                .await,
            Err(Error::Forbidden)
        ));
        assert_eq!(resolver.calls.load(Ordering::SeqCst), 2);
        assert!(matches!(
            reference.fresh_access(None, owner, binding).await,
            Err(Error::CredentialsUnavailable)
        ));
        let wrong_response = Resolver {
            response: OAuthGrantReference {
                provider_subject: "other-subject".into(),
                ..reference.clone()
            },
            calls: AtomicUsize::new(0),
            expired: false,
        };
        assert!(matches!(
            reference
                .fresh_access(Some(&wrong_response), owner, binding)
                .await,
            Err(Error::Forbidden)
        ));
        let expired = Resolver {
            response: reference.clone(),
            calls: AtomicUsize::new(0),
            expired: true,
        };
        assert!(matches!(
            reference.fresh_access(Some(&expired), owner, binding).await,
            Err(Error::CredentialsUnavailable)
        ));
    }
}
