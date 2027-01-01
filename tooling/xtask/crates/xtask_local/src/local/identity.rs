//! The local FusionAuth identity, the shared internal-auth key, and
//! per-instance secrets.
//!
//! These are NOT optional defaults — they're the mandatory contract that the
//! FusionAuth kickstart (which writes them *into* FusionAuth) and the service env
//! (which tells the services what identity to expect) must agree on byte-for-byte.
//! Single-sourcing them here is what prevents the kickstart↔service drift that
//! the old Pulumi-configure-then-patch-`.env` approach kept hitting. IDs and
//! non-authentication fixtures are deterministic and local-only; signing secrets
//! are generated into machine-local state outside every checkout.

use std::io::Write as _;
use std::os::unix::fs::DirBuilderExt as _;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, ensure};

use super::instance::Instance;

#[cfg(test)]
mod test;

/// FusionAuth API key registered by the kickstart and used by services that
/// call the FusionAuth admin API (auth-service).
pub const FUSIONAUTH_API_KEY: &str = "bf69486b-4733-4954-a44e-2e1b5f2c8a91";

/// HS256 signing key id imported by the kickstart and referenced by the tenant
/// / application JWT config.
pub const JWT_SIGNING_KEY_ID: &str = "d7d09513-a3f5-401c-9685-34ab6c552453";

/// Filename holding one local instance's HS256 signing authority.
const JWT_SECRET_FILE: &str = "jwt-signing-secret";

/// Load or create the instance's HS256 secret outside source control.
///
/// FusionAuth imports this value and `rox_auth` reads it as `JWT_SECRET_KEY`.
/// Keeping it stable in machine-local state lets resumed stacks and another
/// worktree controlling the same Docker instance keep validating sessions,
/// without disclosing the signing authority to repository readers.
pub fn jwt_secret(instance: &Instance) -> Result<String> {
    let path = jwt_secret_path(instance)?;
    load_or_create_jwt_secret(&path)
}

fn jwt_secret_path(instance: &Instance) -> Result<PathBuf> {
    #[cfg(test)]
    {
        Ok(instance.artifact_dir().join(JWT_SECRET_FILE))
    }

    #[cfg(not(test))]
    {
        let home = rox_env_var::maybe_read_env("HOME").context("HOME is not set")?;
        Ok(Path::new(&home)
            .join(".local/state/macro-local/identity")
            .join(instance.name())
            .join(JWT_SECRET_FILE))
    }
}

fn load_or_create_jwt_secret(path: &Path) -> Result<String> {
    if let Some(secret) = read_jwt_secret(path)? {
        return Ok(secret);
    }

    let secret: String = rand::random::<[u8; 32]>()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    let parent = path
        .parent()
        .with_context(|| format!("JWT secret path {} has no parent", path.display()))?;
    std::fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(parent)
        .with_context(|| format!("creating JWT secret directory {}", parent.display()))?;
    let mut file = tempfile::NamedTempFile::new_in(parent)
        .with_context(|| format!("staging JWT secret in {}", parent.display()))?;
    file.write_all(secret.as_bytes())
        .with_context(|| format!("writing JWT secret {}", path.display()))?;
    match file.persist_noclobber(path) {
        Ok(_) => Ok(secret),
        Err(error) if error.error.kind() == std::io::ErrorKind::AlreadyExists => {
            return read_jwt_secret(path)?.with_context(|| {
                format!("reading concurrently created JWT secret {}", path.display())
            });
        }
        Err(error) => {
            Err(error.error).with_context(|| format!("creating JWT secret {}", path.display()))
        }
    }
}

fn read_jwt_secret(path: &Path) -> Result<Option<String>> {
    let raw = match std::fs::read_to_string(path) {
        Ok(raw) => raw,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => {
            return Err(error).with_context(|| format!("reading JWT secret {}", path.display()));
        }
    };
    let secret = raw.trim();
    ensure!(
        secret.len() == 64
            && secret
                .bytes()
                .all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase()),
        "JWT secret file {} is invalid; remove it and restart the stack with --fresh",
        path.display(),
    );
    Ok(Some(secret.to_owned()))
}

/// Public fixture key for local Macro API tokens, including CRM settings calls.
pub const ROX_API_TOKEN_PUBLIC_KEY: &str =
    include_str!("identity/macro-api-token.local.public.pem");

/// Local-only fixture signing key. Never use this identity in a deployed environment.
pub const ROX_API_TOKEN_PRIVATE_KEY: &str =
    include_str!("identity/macro-api-token.local.private.pem");

/// An RSA key for signing email attachment links. The stack's storage checks
/// no signature, but the email service signs every link it hands out. A test
/// fixture, not a secret.
pub const ATTACHMENT_LINK_SIGNING_KEY: &str = include_str!(
    "../../../../../../crates/comms/call/outbound/src/s3_recording_storage/test_private_key.pem"
);

/// The populate-JWT lambda id (the unlicensed local variant).
pub const POPULATE_JWT_LAMBDA_ID: &str = "a7f3e8d2-4b91-4c5a-9e6f-1a2b3c4d5e6f";

/// The Macro application id. Client id == application id == JWT `aud`
/// (`AUDIENCE`). Must NOT be FusionAuth's reserved built-in application id
/// (`3c219e58-ed0e-4b18-ad48-f4f92793ae32`, the "FusionAuth" admin app), which
/// already exists on every instance and would make the kickstart's
/// create-application step fail with `[duplicate]applicationId`.
pub const APPLICATION_ID: &str = "22222222-2222-4222-8222-222222222222";

/// A fixed local tenant id (deterministic, local-only). This is FusionAuth's
/// built-in default tenant, pinned via the kickstart `defaultTenantId`
/// variable and reconfigured in place — local is single-tenant by design.
pub const TENANT_ID: &str = "11111111-1111-4111-8111-111111111111";

/// A fixed OAuth client secret (deterministic, local-only).
pub const CLIENT_SECRET: &str = "c3VwZXItc2VjcmV0LWxvY2FsLWNsaWVudC1zZWNyZXQtMDE";

/// The JWT issuer the tenant emits; `rox_auth` checks `iss` against this.
pub const ISSUER: &str = "local.rox.one";

/// Fixed id for the passwordless-login email template the kickstart creates.
pub const PASSWORDLESS_EMAIL_TEMPLATE_ID: &str = "33333333-3333-4333-8333-333333333333";

/// Fixed id for the `google` (plain login) OIDC identity provider. Only created
/// when a Google OAuth client is configured (see `kickstart::GoogleIdp`).
pub const GOOGLE_IDP_ID: &str = "44444444-4444-4444-8444-444444444444";

/// Fixed id for the `google_gmail` (Gmail-scoped) OIDC identity provider.
/// `authentication_service` resolves it by name, so the id only has to be
/// stable, not shared with dev/prod.
pub const GOOGLE_GMAIL_IDP_ID: &str = "55555555-5555-4555-8555-555555555555";

/// Fixed id for the reconcile lambda attached to `google_gmail` (blocks
/// sign-in with a Google account that is linked as a secondary inbox).
pub const RECONCILE_LAMBDA_ID: &str = "66666666-6666-4666-8666-666666666666";

/// Fixed id for the `github` identity provider. Only created when a real
/// GitHub OAuth client is configured (see `kickstart::GithubIdp`).
///
/// Read from both ends, which is why it is here rather than written twice:
/// `authentication_service` resolves the provider *by name* when it starts a
/// link, and separately takes this id from `GITHUB_IDP_ID` for the link calls
/// themselves. The kickstart therefore has to create one provider that is both
/// named `github` and has this id, or the two halves address different things.
pub const GITHUB_IDP_ID: &str = "99999999-9999-4999-8999-999999999999";

/// Fixed id for the `microsoft` OIDC identity provider. Only created when
/// the stack's Outlook emulator stands in for Microsoft (see
/// `kickstart::MicrosoftIdp`). `authentication_service` resolves it by name.
pub const MICROSOFT_IDP_ID: &str = "77777777-7777-4777-8777-777777777777";

/// Fixed id for the reconcile lambda attached to `microsoft` (refuses a
/// sign-in whose email domain Microsoft has not verified).
pub const MICROSOFT_RECONCILE_LAMBDA_ID: &str = "88888888-8888-4888-8888-888888888888";

/// Local from-address for FusionAuth-sent mail (lands in Mailpit).
pub const MAIL_FROM: &str = "noreply@macro.local";

/// The internal service-to-service auth key in local mode. Services read it as
/// `INTERNAL_API_SECRET_KEY`; the FusionAuth kickstart's user webhooks send it
/// as `x-internal-auth-key`. They MUST match (a mismatch makes the webhook's
/// new-user registration fail), so both sides read this one constant. Local-only.
pub const INTERNAL_AUTH_KEY: &str = "local";

/// Localhost OAuth redirect URI for a service published on `port`.
///
/// FusionAuth's kickstart authorizes authentication_service at the instance's
/// auth port. Agent MCP callbacks instead use the instance's HTTPS proxy.
/// Auth-service reads this value as `FUSIONAUTH_OAUTH_REDIRECT_URI`.
pub fn oauth_redirect_uri(port: u16) -> String {
    format!("http://localhost:{port}/oauth/redirect")
}

/// Deterministically derive a local-only internal secret from a label and the
/// instance name, so every container in one instance agrees (e.g. services and
/// sync_service must share `INTERNAL_API_SECRET_KEY`) while different instances
/// stay isolated. Local-only; never a real secret.
pub fn instance_secret(label: &str, instance: &str) -> String {
    format!("local-{instance}-{label}")
}
