//! Signs a person in with a passkey alone: no email address, no emailed code.
//!
//! The browser offers the passkeys it holds for this site, and the one the
//! person picks says whose account it is. The server therefore never tells a
//! visitor whether some address has an account or a passkey.

use axum::{
    Json,
    extract::State,
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
};
use fusionauth::{FusionAuthClient, error::FusionAuthClientError};
use shared_types::response::EmptyResponse;
use sqlx::PgPool;
use tower_cookies::Cookies;
use tracing::field::Empty;
use uuid::Uuid;

use super::passkey::{map_webauthn_error, note_signin, record_passkey_stepups};
use crate::{
    api::{
        context::ApiContext,
        new_session::{set_session_cookies, start_session},
        utils::device_name,
    },
    service::{
        owner_reporting::{SIGNIN_ATTEMPT, SIGNIN_REFUSED, SIGNIN_SUCCESS},
        passkey_sign_in::{PasskeyOwner, find_passkey_owner},
        webauthn::{
            AssertionInput, WebAuthnConfig, WebAuthnError, decode_b64_bytes,
            generate_challenge_b64, update_credential_after_assertion, verify_assertion,
        },
    },
};

#[cfg(test)]
mod test;

/// How this sign-in is named in the owner's report.
const SOURCE: &str = "passkey_sign_in";

#[derive(serde::Serialize, utoipa::ToSchema)]
pub(in crate::api) struct PasskeySignInChallenge {
    /// Names this attempt; send it back with the passkey's answer.
    attempt_id: Uuid,
    /// Base64url challenge for `navigator.credentials.get`.
    challenge: String,
    /// The site the passkeys belong to.
    rp_id: String,
}

#[derive(serde::Deserialize, utoipa::ToSchema)]
pub(in crate::api) struct PasskeySignInRequest {
    attempt_id: Uuid,
    credential_id: String,
    client_data_json: String,
    authenticator_data: String,
    signature: String,
}

/// Issues the challenge for a passkey sign-in.
#[utoipa::path(
    post,
    operation_id = "passkey_sign_in_challenge",
    path = "/login/passkey/challenge",
    responses(
        (status = 200, body = PasskeySignInChallenge),
        (status = 500, body = String),
    )
)]
#[tracing::instrument(name = "auth.passkey_sign_in.challenge", skip_all)]
pub(in crate::api) async fn challenge(
    State(ctx): State<ApiContext>,
) -> Result<Json<PasskeySignInChallenge>, Response> {
    let attempt_id = Uuid::now_v7();
    let challenge = generate_challenge_b64();
    ctx.rox_cache_client
        .set_passkey_sign_in_challenge(&attempt_id.to_string(), &challenge)
        .await
        .map_err(|error| {
            tracing::error!(error = ?error, "unable to store passkey sign-in challenge");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                "unable to store challenge",
            )
                .into_response()
        })?;

    Ok(Json(PasskeySignInChallenge {
        attempt_id,
        challenge,
        rp_id: WebAuthnConfig::from_env().rp_id,
    }))
}

/// Verifies the passkey's answer and signs its owner in.
#[utoipa::path(
    post,
    operation_id = "passkey_sign_in",
    path = "/login/passkey",
    request_body = PasskeySignInRequest,
    responses(
        (status = 200, body = EmptyResponse),
        (status = 400, body = String),
        (status = 403, body = String),
        (status = 404, body = String),
        (status = 500, body = String),
        (status = 502, body = String),
    )
)]
#[tracing::instrument(
    name = "auth.passkey_sign_in",
    skip_all,
    fields(attempt_id = %request.attempt_id, outcome = Empty)
)]
pub(in crate::api) async fn handler(
    State(ctx): State<ApiContext>,
    cookies: Cookies,
    headers: HeaderMap,
    Json(request): Json<PasskeySignInRequest>,
) -> Result<Json<EmptyResponse>, Response> {
    let span = tracing::Span::current();

    let challenge = ctx
        .rox_cache_client
        .take_passkey_sign_in_challenge(&request.attempt_id.to_string())
        .await
        .map_err(|error| {
            span.record("outcome", "lookup_failed");
            tracing::error!(error = ?error, "unable to look up passkey sign-in challenge");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                "unable to look up challenge",
            )
                .into_response()
        })?
        .ok_or_else(|| {
            // Anyone can post here, so only an attempt this server started
            // reaches the owner's report.
            span.record("outcome", "unknown_attempt");
            map_webauthn_error(WebAuthnError::ChallengeNotFoundOrExpired)
        })?;
    note_signin(&ctx.db, SOURCE, SIGNIN_ATTEMPT, None, None);

    let owner = verified_owner(&ctx.db, &WebAuthnConfig::from_env(), &challenge, &request)
        .await
        .map_err(|error| {
            span.record("outcome", "refused");
            note_signin(&ctx.db, SOURCE, SIGNIN_REFUSED, None, Some(reason(&error)));
            map_webauthn_error(error)
        })?;

    let account_id = Some(owner.credential.account_id);
    refuse_managed_address(&ctx.auth_client, &owner.email)
        .await
        .map_err(|refusal| {
            span.record("outcome", refusal.reason());
            note_signin(
                &ctx.db,
                SOURCE,
                SIGNIN_REFUSED,
                account_id,
                Some(refusal.reason()),
            );
            refusal.into_response()
        })?;
    let tokens = start_session(
        &ctx.db,
        &ctx.auth_client,
        &owner.email,
        device_name(&headers),
    )
    .await
    .map_err(|error| {
        span.record("outcome", "session_failed");
        let reason = Some(error.refusal_reason());
        note_signin(&ctx.db, SOURCE, SIGNIN_REFUSED, account_id, reason);
        error.into_response()
    })?;
    record_passkey_stepups(
        &ctx.db,
        &headers,
        Some(&tokens.access_token),
        owner.credential.account_id,
    )
    .await?;

    set_session_cookies(&cookies, &tokens);
    span.record("outcome", "signed_in");
    note_signin(&ctx.db, SOURCE, SIGNIN_SUCCESS, account_id, None);
    Ok(Json(EmptyResponse::default()))
}

/// Why an address cannot sign in here, whatever proof it brings.
#[derive(Debug, thiserror::Error)]
enum ManagedAddress {
    #[error("the address signs in through its organization")]
    SsoRequired,
    #[error("unable to look up identity providers")]
    Lookup(#[source] FusionAuthClientError),
}

impl ManagedAddress {
    fn reason(&self) -> &'static str {
        match self {
            ManagedAddress::SsoRequired => "sso_required",
            ManagedAddress::Lookup(_) => "upstream_unavailable",
        }
    }
}

impl IntoResponse for ManagedAddress {
    fn into_response(self) -> Response {
        match self {
            ManagedAddress::SsoRequired => {
                (StatusCode::FORBIDDEN, "sign in through your organization")
            }
            ManagedAddress::Lookup(_) => (
                StatusCode::BAD_GATEWAY,
                "unable to look up identity providers",
            ),
        }
        .into_response()
    }
}

/// An organization that runs its own sign-in decides who gets in, so a passkey
/// does not go around it, as an emailed code does not.
async fn refuse_managed_address(
    auth_client: &FusionAuthClient,
    email: &str,
) -> Result<(), ManagedAddress> {
    match auth_client
        .lookup_identity_provider(&email.to_lowercase())
        .await
    {
        Ok(None) => Ok(()),
        Ok(Some(_)) => Err(ManagedAddress::SsoRequired),
        Err(error) => {
            tracing::error!("unable to look up identity providers");
            Err(ManagedAddress::Lookup(error))
        }
    }
}

fn reason(error: &WebAuthnError) -> &'static str {
    match error {
        WebAuthnError::ChallengeNotFoundOrExpired => "challenge_expired",
        WebAuthnError::CredentialNotFound => "credential_not_found",
        WebAuthnError::Database(_) => "upstream_unavailable",
        _ => "verification_failed",
    }
}

/// Finds whose passkey answered and checks the answer. Always requires the
/// authenticator to have verified the person (fingerprint, face or PIN): the
/// passkey is the only proof here, so holding the device is not enough.
async fn verified_owner(
    db: &PgPool,
    config: &WebAuthnConfig,
    challenge: &str,
    request: &PasskeySignInRequest,
) -> Result<PasskeyOwner, WebAuthnError> {
    let credential_id = decode_b64_bytes(&request.credential_id)?;
    let owner = find_passkey_owner(db, &credential_id)
        .await?
        .ok_or(WebAuthnError::CredentialNotFound)?;

    let verified = verify_assertion(
        config,
        challenge,
        &owner.credential,
        &AssertionInput {
            credential_id: &request.credential_id,
            client_data_json: &request.client_data_json,
            authenticator_data: &request.authenticator_data,
            signature: &request.signature,
        },
    )?;
    if !verified.user_verified {
        return Err(WebAuthnError::UserVerificationRequired);
    }

    update_credential_after_assertion(db, owner.credential.id, &verified).await?;
    Ok(owner)
}
