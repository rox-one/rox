//! The public MCP's user API key path, open to every active non-delegated
//! user API key validated by [`PgUserApiKeyAuthorizer`] (human user keys,
//! registered AI agent keys, and agent teammate keys). Delegated
//! account-manager keys are rejected by [`mcp_auth_proxy::domain::user_api_keys::McpUserApiKeys`],
//! and OmniRoute inference keys are rejected before querying Postgres.

use std::sync::Arc;

use mcp_auth_proxy::domain::user_api_keys::McpUserApiKeys;
use rox_authorization_outbound::{PgUserApiKeyAuthorizationRepo, PgUserApiKeyAuthorizer};

#[cfg(test)]
mod test;

/// Builds the revocable user API key verifier shared by the public MCP router.
pub(crate) fn user_api_keys(db: sqlx::PgPool) -> Arc<dyn McpUserApiKeys> {
    Arc::new(PgUserApiKeyAuthorizer::new(
        PgUserApiKeyAuthorizationRepo::new(db),
    ))
}
