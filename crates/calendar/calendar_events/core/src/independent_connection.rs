//! Provider-neutral calendar connection identity; independent CalDAV credentials
//! must never impersonate a mail link or bearer-token provider.
use uuid::Uuid;

/// A calendar connection's identity namespace, not an external calendar ID.
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum CalendarConnectionId {
    /// Existing inbox-backed Google, Microsoft or Rox calendar.
    EmailLink(Uuid),
    /// An independent owner-only calendar connection.
    Independent(Uuid),
}

/// Exact owner and generation of an independent calendar connection.
/// The owner UUID is the stable ROX identity; the canonical actor is checked
/// independently against the current identity mapping by the repository.
#[derive(Clone, PartialEq, Eq)]
pub struct IndependentConnectionScope {
    /// Stable owner.
    pub owner: Uuid,
    /// Canonical ROX user ID, not an Apple Account address.
    pub actor: String,
    /// Independent connection ID.
    pub connection: Uuid,
    /// Credential and sync fence, incremented on reconnect and disconnect.
    pub generation: i64,
}
impl std::fmt::Debug for IndependentConnectionScope {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("IndependentConnectionScope([REDACTED])")
    }
}
impl IndependentConnectionScope {
    /// Refuse malformed owner/generation bindings before any persistence call.
    pub fn validate(&self) -> Result<(), IndependentConnectionError> {
        if self.owner.is_nil()
            || self.connection.is_nil()
            || self.generation <= 0
            || self.actor.is_empty()
            || self.actor.len() > 512
            || self
                .actor
                .chars()
                .any(|c| c.is_control() || c.is_whitespace())
        {
            return Err(IndependentConnectionError::Invalid);
        }
        Ok(())
    }
    /// Candidate generation for a reconnect.
    pub fn next_generation(&self) -> Result<Self, IndependentConnectionError> {
        self.validate()?;
        let mut next = self.clone();
        next.generation = self
            .generation
            .checked_add(1)
            .ok_or(IndependentConnectionError::Invalid)?;
        Ok(next)
    }
}

/// An independent connection never participates in existing inbox sharing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IndependentConnectionStatus {
    /// Verified and able to synchronize.
    Active,
    /// Provider rejected credentials; owner must reconnect.
    ReauthRequired,
    /// Disabled locally; no remote calendar changes.
    Disconnected,
}
/// Failures never carry app passwords, provider bodies or account addresses.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum IndependentConnectionError {
    /// Invalid input.
    #[error("Invalid calendar connection")]
    Invalid,
    /// Wrong owner, generation or connection state.
    #[error("Calendar connection changed or is not accessible")]
    Changed,
    /// Persistence or cryptographic service unavailable.
    #[error("Calendar connection temporarily unavailable")]
    Unavailable,
}

/// Validate an Apple Account login without guessing a server from its domain.
pub fn validate_icloud_login(login: &str) -> Result<(), IndependentConnectionError> {
    let Some((local, domain)) = login.split_once('@') else {
        return Err(IndependentConnectionError::Invalid);
    };
    if local.is_empty()
        || domain.is_empty()
        || domain.contains('@')
        || login.len() > 254
        || login.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return Err(IndependentConnectionError::Invalid);
    }
    Ok(())
}
#[cfg(test)]
mod test {
    use super::*;
    #[test]
    fn identity_namespaces_and_generation_are_distinct() {
        let id = Uuid::from_u128(1);
        assert_ne!(
            CalendarConnectionId::EmailLink(id),
            CalendarConnectionId::Independent(id)
        );
        let scope = IndependentConnectionScope {
            owner: id,
            actor: "macro|owner@example.com".into(),
            connection: id,
            generation: 1,
        };
        assert_eq!(scope.next_generation().unwrap().generation, 2);
        assert_eq!(scope.generation, 1);
        assert!(
            IndependentConnectionScope {
                generation: i64::MAX,
                ..scope.clone()
            }
            .next_generation()
            .is_err()
        );
        assert!(!format!("{scope:?}").contains("owner@example.com"));
    }
    #[test]
    fn apple_login_is_not_a_server_selector() {
        assert!(validate_icloud_login("someone@example.com").is_ok());
        for malformed in ["", "http://example.org", "foo@bar@baz", "a@b\n", "a@"] {
            assert!(validate_icloud_login(malformed).is_err());
        }
    }
}
