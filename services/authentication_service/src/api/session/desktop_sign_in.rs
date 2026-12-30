//! Signs the desktop app in with the session a person already has in their
//! browser, the way RFC 8252 lets a native app do it.
//!
//! The app opens the website in the system browser with the hash of a secret
//! it keeps (PKCE). The website, once the person confirms, asks [`authorize`]
//! for a one-time code and hands it to the app through a loopback address. The
//! app trades the code and its secret for a session of its own at [`token`].
//! The code alone is worthless: whoever reads it lacks the secret.

use axum::{
    Json,
    extract::State,
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
};
use rox_authorization_inbound::{OptionalMacroAuthorizationExtractor, UserOnly, is_in_person};
use rox_cache_client::RoxCache;
use shared_types::response::{ErrorResponse, UserTokensResponse};
use tower_cookies::Cookies;
use tracing::field::Empty;

use super::pkce::{CodeChallenge, answers, code_hash};
use crate::api::{
    context::{ApiContext, AuthorizationService},
    new_session::{NewSessionError, set_session_cookies, start_session},
    utils::device_name,
    utils::generate_session_code,
};

#[cfg(test)]
mod test;

/// What a code grants, kept in the cache until the app redeems it.
#[derive(serde::Serialize, serde::Deserialize)]
struct Grant {
    email: String,
    code_challenge: String,
}

#[derive(serde::Deserialize, utoipa::ToSchema)]
pub(in crate::api) struct DesktopSignInRequest {
    /// Base64url SHA-256 of the secret the desktop app keeps (PKCE `S256`).
    code_challenge: String,
    /// The account the page named when the person agreed. Another tab may have
    /// changed the browser's account since.
    user_id: String,
}

#[derive(serde::Serialize, utoipa::ToSchema)]
pub(in crate::api) struct DesktopSignInCode {
    /// One-time code for the desktop app that owns the secret.
    code: String,
}

#[derive(serde::Deserialize, utoipa::ToSchema)]
pub(in crate::api) struct DesktopSignInTokenRequest {
    /// The one-time code the website handed over.
    code: String,
    /// The secret whose hash started this sign-in.
    code_verifier: String,
}

fn refusal(status: StatusCode, message: &'static str) -> Response {
    (
        status,
        Json(ErrorResponse {
            message: message.into(),
        }),
    )
        .into_response()
}

/// Issues a one-time code that signs the desktop app in as the caller.
///
/// Only the person's own session may ask: an agent, a routine, an artifact's
/// page or an API token would otherwise turn its limited access into a full
/// session.
#[utoipa::path(
    post,
    operation_id = "desktop_sign_in_authorize",
    path = "/session/desktop/authorize",
    request_body = DesktopSignInRequest,
    responses(
        (status = 200, body = DesktopSignInCode),
        (status = 400, body = ErrorResponse),
        (status = 401, body = ErrorResponse),
        (status = 403, body = ErrorResponse),
        (status = 409, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(name = "auth.desktop_sign_in.authorize", skip_all)]
pub(in crate::api) async fn authorize(
    State(ctx): State<ApiContext>,
    caller: OptionalMacroAuthorizationExtractor<AuthorizationService, UserOnly>,
    headers: HeaderMap,
    Json(request): Json<DesktopSignInRequest>,
) -> Result<Json<DesktopSignInCode>, Response> {
    let Some(user) = caller.authorization else {
        return Err(refusal(StatusCode::UNAUTHORIZED, "sign in first"));
    };
    if !is_in_person(&user, &headers) {
        return Err(refusal(
            StatusCode::FORBIDDEN,
            "only you can sign the desktop app in, not a program",
        ));
    }
    if !names_account(&request.user_id, user.rox_user_id.as_ref()) {
        return Err(refusal(
            StatusCode::CONFLICT,
            "the browser is signed in to another account now",
        ));
    }
    if CodeChallenge::parse(&request.code_challenge).is_none() {
        return Err(refusal(StatusCode::BAD_REQUEST, "invalid code challenge"));
    }

    let email = rox_db_client::user::get::sign_in_address(&ctx.db, user.rox_user_id.as_ref())
        .await
        .map_err(|error| {
            tracing::error!(error = ?error, "unable to read the account's address");
            refusal(StatusCode::INTERNAL_SERVER_ERROR, "unable to read account")
        })?;
    let code = issue_code(
        &ctx.rox_cache_client,
        &Grant {
            email,
            code_challenge: request.code_challenge,
        },
    )
    .await
    .map_err(|error| {
        tracing::error!(error = ?error, "unable to store desktop sign-in code");
        refusal(StatusCode::INTERNAL_SERVER_ERROR, "unable to store code")
    })?;

    Ok(Json(DesktopSignInCode { code }))
}

/// User ids hold an email address, and some keep its capitals.
fn names_account(shown: &str, signed_in: &str) -> bool {
    shown.eq_ignore_ascii_case(signed_in)
}

async fn issue_code(cache: &RoxCache, grant: &Grant) -> anyhow::Result<String> {
    let code = generate_session_code();
    cache
        .set_desktop_sign_in(&code_hash(&code), &serde_json::to_string(grant)?)
        .await?;
    Ok(code)
}

/// Trades a one-time code and the secret behind its challenge for a session of
/// the desktop app's own.
#[utoipa::path(
    post,
    operation_id = "desktop_sign_in_token",
    path = "/session/desktop/token",
    request_body = DesktopSignInTokenRequest,
    responses(
        (status = 200, body = UserTokensResponse),
        (status = 400, body = ErrorResponse),
        (status = 403, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
        (status = 502, body = ErrorResponse),
    )
)]
pub(in crate::api) async fn token(
    State(ctx): State<ApiContext>,
    cookies: Cookies,
    headers: HeaderMap,
    Json(request): Json<DesktopSignInTokenRequest>,
) -> Result<Json<UserTokensResponse>, RedeemError> {
    let tokens = redeem(&ctx.rox_cache_client, &request, async |email| {
        start_session(&ctx.db, &ctx.auth_client, email, device_name(&headers)).await
    })
    .await?;

    set_session_cookies(&cookies, &tokens);
    Ok(Json(tokens))
}

/// Why a code did not sign the app in.
#[derive(Debug, thiserror::Error)]
pub(in crate::api) enum RedeemError {
    #[error("unable to look up the code")]
    Lookup,
    /// One answer for an unknown, expired or used code and for a wrong secret.
    #[error("the code or its secret is not valid")]
    Invalid,
    #[error(transparent)]
    Session(#[from] NewSessionError),
}

impl IntoResponse for RedeemError {
    fn into_response(self) -> Response {
        match self {
            RedeemError::Lookup => {
                refusal(StatusCode::INTERNAL_SERVER_ERROR, "unable to look up code")
            }
            RedeemError::Invalid => refusal(StatusCode::BAD_REQUEST, "invalid code"),
            RedeemError::Session(error) => error.into_response(),
        }
    }
}

/// Takes the code first and checks the secret after, so a code meets one guess
/// at most: a wrong secret spends it.
#[tracing::instrument(name = "auth.desktop_sign_in.redeem", skip_all, fields(outcome = Empty))]
async fn redeem(
    cache: &RoxCache,
    request: &DesktopSignInTokenRequest,
    start_session: impl AsyncFnOnce(&str) -> Result<UserTokensResponse, NewSessionError>,
) -> Result<UserTokensResponse, RedeemError> {
    let span = tracing::Span::current();

    let stored = cache
        .take_desktop_sign_in(&code_hash(&request.code))
        .await
        .map_err(|error| {
            span.record("outcome", "lookup_failed");
            tracing::error!(error = ?error, "unable to look up desktop sign-in code");
            RedeemError::Lookup
        })?;
    let Some(stored) = stored else {
        span.record("outcome", "unknown_code");
        return Err(RedeemError::Invalid);
    };
    let grant: Grant = serde_json::from_str(&stored).map_err(|_| {
        span.record("outcome", "lookup_failed");
        tracing::error!("stored desktop sign-in grant is unreadable");
        RedeemError::Lookup
    })?;

    if !answers(&request.code_verifier, &grant.code_challenge) {
        span.record("outcome", "wrong_secret");
        tracing::warn!("desktop sign-in code presented with the wrong secret");
        return Err(RedeemError::Invalid);
    }

    let tokens = start_session(&grant.email).await.inspect_err(|_| {
        span.record("outcome", "session_failed");
    })?;
    span.record("outcome", "signed_in");
    Ok(tokens)
}
