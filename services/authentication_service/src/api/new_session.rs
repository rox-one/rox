//! Starts a session for a person whom some other proof already identified: a
//! passkey, or a session of theirs in the browser. Each caller gets its own
//! FusionAuth session, so ending one leaves the others signed in.

use std::borrow::Cow;

use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use fusionauth::{FusionAuthClient, error::FusionAuthClientError};
use rox_auth::constant::SessionCookieScope;
use rox_db_client::user::account::AccountStatus;
use shared_types::response::{ErrorResponse, UserTokensResponse};
use sqlx::PgPool;
use tower_cookies::Cookies;
use tracing::field::Empty;

use crate::{
    api::utils::{
        clear_legacy_domain_session_cookies, create_access_token_cookie,
        create_refresh_token_cookie, default_redirect_url,
    },
    service::webauthn::{WebAuthnError, get_account_passkey_state_for_email},
};

#[cfg(test)]
mod test;

/// Why no session was started.
#[derive(Debug, thiserror::Error)]
pub(in crate::api) enum NewSessionError {
    #[error("the account is suspended or closed")]
    AccountInactive,
    #[error("the email address is blocked")]
    EmailBlocked,
    #[error("unable to look up blocked email addresses")]
    BlockedEmails(#[source] anyhow::Error),
    #[error("unable to read the account's status")]
    AccountStatus(#[source] WebAuthnError),
    #[error("unable to start the session")]
    SignIn(#[source] FusionAuthClientError),
}

impl NewSessionError {
    /// How the owner's sign-in report names this refusal.
    pub(in crate::api) fn refusal_reason(&self) -> &'static str {
        match self {
            NewSessionError::AccountInactive => "account_inactive",
            NewSessionError::EmailBlocked => "email_blocked",
            NewSessionError::BlockedEmails(_)
            | NewSessionError::AccountStatus(_)
            | NewSessionError::SignIn(_) => "upstream_unavailable",
        }
    }
}

impl IntoResponse for NewSessionError {
    fn into_response(self) -> Response {
        let (status, message) = match self {
            NewSessionError::AccountInactive => (StatusCode::FORBIDDEN, "account is inactive"),
            NewSessionError::EmailBlocked => (StatusCode::FORBIDDEN, "unable to login"),
            NewSessionError::SignIn(FusionAuthClientError::Upstream { .. }) => {
                (StatusCode::BAD_GATEWAY, "unable to start session")
            }
            NewSessionError::BlockedEmails(_)
            | NewSessionError::AccountStatus(_)
            | NewSessionError::SignIn(_) => {
                (StatusCode::INTERNAL_SERVER_ERROR, "unable to start session")
            }
        };
        (
            status,
            Json(ErrorResponse {
                message: message.into(),
            }),
        )
            .into_response()
    }
}

/// Whether sign-in is closed to `email`, itself or without its `+alias`.
pub(in crate::api) async fn is_email_blocked(db: &PgPool, email: &str) -> anyhow::Result<bool> {
    let email = email.to_lowercase();
    let without_alias = email_validator::remove_email_alias(&email)
        .unwrap_or(Cow::Borrowed(email.as_str()))
        .to_string();
    let blocked =
        rox_db_client::blocked_email::get_blocked_emails(db, &[&email, &without_alias]).await?;
    Ok(!blocked.is_empty())
}

/// Refuses `email` when the address is blocked or its account is suspended or
/// closed.
pub(in crate::api) async fn ensure_may_sign_in(
    db: &PgPool,
    email: &str,
) -> Result<(), NewSessionError> {
    let blocked = is_email_blocked(db, email).await.map_err(|error| {
        tracing::error!(error = ?error, "unable to look up blocked email for a new session");
        NewSessionError::BlockedEmails(error)
    })?;
    if blocked {
        return Err(NewSessionError::EmailBlocked);
    }
    let status = get_account_passkey_state_for_email(db, email)
        .await
        .map_err(|error| {
            tracing::error!(error = ?error, "unable to read account status for a new session");
            NewSessionError::AccountStatus(error)
        })?
        .status;
    match status {
        Some(AccountStatus::Suspended | AccountStatus::Closed) => {
            Err(NewSessionError::AccountInactive)
        }
        _ => Ok(()),
    }
}

/// Starts a session for `email`, unless the address is blocked or its account
/// is suspended or closed.
///
/// The span records the outcome only: the email is personal data, and errors
/// from the sign-in provider can quote it.
#[tracing::instrument(name = "auth.new_session", skip_all, fields(outcome = Empty))]
pub(in crate::api) async fn start_session(
    db: &PgPool,
    auth_client: &FusionAuthClient,
    email: &str,
    device_name: Option<&str>,
) -> Result<UserTokensResponse, NewSessionError> {
    let span = tracing::Span::current();

    ensure_may_sign_in(db, email).await.inspect_err(|error| {
        span.record("outcome", error.refusal_reason());
    })?;

    // Starting and completing a passwordless login here sends no email: the
    // code never leaves this function.
    let signed_in = async {
        let code = auth_client
            .start_passwordless_login(email, default_redirect_url().as_str(), None)
            .await?;
        auth_client
            .complete_passwordless_login(&code, device_name)
            .await
    }
    .await
    .map_err(|error| {
        span.record("outcome", "sign_in_failed");
        tracing::error!("the sign-in provider did not start a new session");
        NewSessionError::SignIn(error)
    })?;

    span.record("outcome", "started");
    Ok(UserTokensResponse {
        access_token: signed_in.token,
        refresh_token: signed_in.refresh_token,
    })
}

/// Sets the new session's cookies in place of any older session's.
pub(in crate::api) fn set_session_cookies(cookies: &Cookies, tokens: &UserTokensResponse) {
    cookies.add(create_access_token_cookie(&tokens.access_token));
    cookies.add(create_refresh_token_cookie(&tokens.refresh_token));
    if SessionCookieScope::from_env().is_host_only() {
        for cleared in clear_legacy_domain_session_cookies() {
            cookies.add(cleared);
        }
    }
}
