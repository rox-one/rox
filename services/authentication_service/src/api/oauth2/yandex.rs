//! Dedicated Yandex mailbox callback. A callback is not a sign-in or an
//! activated inbox; until the email activation port exists this fails closed.
use crate::api::{
    context::ApiContext, login::sso::is_allowed_original_url,
    oauth2::account_link::build_return_redirect,
};
use crate::yandex_mail::YandexMailError;
use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use url::Url;
#[derive(serde::Deserialize)]
pub(super) struct Params {
    state: String,
    code: Option<String>,
    error: Option<String>,
}
#[tracing::instrument(skip_all)]
pub(super) async fn handler(
    State(ctx): State<ApiContext>,
    Query(params): Query<Params>,
) -> Response {
    let Some(service) = ctx.yandex_mail.as_ref() else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let Ok(info) = service.callback_info(&params.state).await else {
        return StatusCode::BAD_REQUEST.into_response();
    };
    let Ok(url) = Url::parse(&info.return_uri) else {
        return StatusCode::BAD_REQUEST.into_response();
    };
    if !is_allowed_original_url(&url) {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let id = info.id.to_string();
    let redirect = |key: &str, value: &str| {
        build_return_redirect(
            &info.return_uri,
            &[("link_id", &id), ("provider", "yandex"), (key, value)],
        )
        .unwrap_or_else(IntoResponse::into_response)
    };
    if params.error.is_some() || params.code.is_none() {
        let _ = service.cancel(&info).await;
        return redirect(
            "email_link_error",
            if params.error.as_deref() == Some("access_denied") {
                "cancelled"
            } else {
                "failed"
            },
        );
    }
    let Some(code) = params.code.as_deref() else {
        return StatusCode::BAD_REQUEST.into_response();
    };
    match service.stage_callback(&params.state, code).await {
        Ok(_) => redirect("email_link_notice", "yandex_activation_pending"),
        Err(error) => {
            let value = match error {
                YandexMailError::InvalidState | YandexMailError::InvalidAttempt => "expired",
                YandexMailError::OwnershipConflict | YandexMailError::InvalidIdentity => {
                    "identity_conflict"
                }
                _ => "failed",
            };
            // Only cancel unclaimed attempts; a replay cannot delete a staged grant.
            let _ = service.cancel(&info).await;
            redirect("email_link_error", value)
        }
    }
}
