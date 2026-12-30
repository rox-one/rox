//! Immutable personal recipe definitions and exact activation identity.
//! No request can choose an owner or supply an executable schema.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use super::personal_action::validate_recipe;

/// The server's schema contract, included in every content digest.
pub const SCHEMA_ID: &str = "personal-action:v1:object-input";

/// Draft content from the authenticated author.
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActionContent {
    /// Display name. Never an executable identifier.
    pub name: String,
    /// Exact, validated version-one JSON bytes.
    pub recipe: String,
}

impl ActionContent {
    /// Validate and hash the exact name, schema and recipe bytes.
    pub fn digest(&self) -> Result<String, super::personal_action::PersonalActionError> {
        if self.name.is_empty()
            || self.name.len() > 64
            || !self
                .name
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b' ' | b'_' | b'-'))
        {
            return Err(super::personal_action::PersonalActionError::InvalidName);
        }
        validate_recipe(&self.recipe)?;
        let mut h = Sha256::new();
        h.update(SCHEMA_ID.as_bytes());
        h.update([0]);
        h.update(self.name.as_bytes());
        h.update([0]);
        h.update(self.recipe.as_bytes());
        Ok(hex::encode(h.finalize()))
    }
}

/// Exact version consent/optimistic concurrency token.
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActionVersion {
    /// Server-issued version.
    pub version: i64,
    /// Server-calculated content hash shown in the preview.
    pub digest: String,
    /// Activation generation shown in the preview; stale clicks cannot revive a revoked action.
    pub activation_epoch: i64,
}

/// Request to replace one current immutable version.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EditAction {
    /// Exact current version to replace.
    pub expected: ActionVersion,
    /// New definition; never inherits activation.
    pub content: ActionContent,
}

/// Current version of an action returned only to the owner.
#[derive(Clone, Serialize, sqlx::FromRow)]
pub struct ActionView {
    /// Server-issued action id.
    pub action_id: Uuid,
    /// Immutable content version.
    pub version: i64,
    /// Display name.
    pub name: String,
    /// Exact definition shown for review.
    pub recipe: String,
    /// Content hash binding schema, name and definition.
    pub digest: String,
    /// Current activation generation.
    pub activation_epoch: i64,
    /// Activation time if enabled.
    pub activated_at: Option<DateTime<Utc>>,
    /// Absolute expiry.
    pub expires_at: DateTime<Utc>,
}

impl std::fmt::Debug for ActionView {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ActionView")
            .field("action_id", &self.action_id)
            .field("version", &self.version)
            .field("activation_epoch", &self.activation_epoch)
            .finish_non_exhaustive()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exact_bytes_and_name_bind_digest_and_unsupported_content_refuses() {
        let mut c = ActionContent {
            name: "Select ID".into(),
            recipe:
                r#"{"version":"v1","fields":[{"name":"id","value":{"op":"copy","path":["id"]}}]}"#
                    .into(),
        };
        let first = c.digest().unwrap();
        assert_eq!(first.len(), 64);
        assert_eq!(c.digest().unwrap(), first);
        c.recipe.push(' ');
        assert_ne!(c.digest().unwrap(), first);
        c.name = "Renamed".into();
        assert_ne!(c.digest().unwrap(), first);
        c.recipe = r#"{"version":"v2","fields":[]}"#.into();
        assert!(c.digest().is_err());
    }
}
