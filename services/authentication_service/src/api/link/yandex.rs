//! Authenticated Yandex mailbox consent start, separately gated from SSO.
use crate::api::{
    context::{ApiContext, AuthorizationService},
    login::sso::is_allowed_original_url,
};
use crate::yandex_mail::YandexMailError;
use axum::{
    Json,
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use rox_authorization_inbound::{AccountHolderOrInternal, RoxAuthorizationExtractor};
use serde_utils::urlencode::UrlEncoded;
use shared_types::response::ErrorResponse;
use url::Url;
use uuid::Uuid;

#[derive(serde::Deserialize)]
pub(crate) struct InitYandexQuery {
    original_url: UrlEncoded<Url>,
    reconnect_link_id: Option<Uuid>,
}
#[derive(serde::Serialize, utoipa::ToSchema)]
pub struct InitYandexLinkResponse {
    pub authorization_url: String,
    pub link_id: Uuid,
}
#[utoipa::path(post,path="/link/yandex",operation_id="init_yandex_link",
    params(("original_url"=String,Query),("reconnect_link_id"=Option<Uuid>,Query)),
    responses((status=200,body=InitYandexLinkResponse),(status=400,body=ErrorResponse),(status=401,body=ErrorResponse),(status=402,body=ErrorResponse),(status=404,body=ErrorResponse),(status=429,body=ErrorResponse),(status=503,body=ErrorResponse)))]
#[tracing::instrument(skip_all)]
pub async fn init_yandex_link_handler(
    State(ctx): State<ApiContext>,
    Query(input): Query<InitYandexQuery>,
    authorization: RoxAuthorizationExtractor<AuthorizationService, AccountHolderOrInternal>,
) -> Result<Json<InitYandexLinkResponse>, Response> {
    let service = ctx
        .yandex_mail
        .as_ref()
        .filter(|s| s.activation_ready())
        .ok_or_else(|| error(YandexMailError::ActivationNotReady))?;
    let actor = &authorization.authorization.user.rox_user_id;
    if !ctx
        .imap_enrollment_policy
        .enabled(ctx.email_connection_flags.as_ref(), actor)
        .await
    {
        return Err(error(YandexMailError::ActivationNotReady));
    }
    let return_uri = input.original_url.0;
    if !is_allowed_original_url(&return_uri) {
        return Err(plain_error(StatusCode::BAD_REQUEST, "invalid return URL"));
    }
    let owner = Uuid::parse_str(&authorization.authorization.user.user_context.fusion_user_id)
        .map_err(|_| error(YandexMailError::InvalidIdentity))?;
    let started = service
        .begin(
            owner,
            actor.to_string(),
            return_uri.into(),
            input.reconnect_link_id,
        )
        .await
        .map_err(error)?;
    Ok(Json(InitYandexLinkResponse {
        authorization_url: started.authorization_url.into(),
        link_id: started.attempt_id,
    }))
}
fn plain_error(status: StatusCode, message: &str) -> Response {
    (
        status,
        Json(ErrorResponse {
            message: message.to_owned().into(),
        }),
    )
        .into_response()
}
fn error(error: YandexMailError) -> Response {
    let status = match &error {
        YandexMailError::ActivationNotReady | YandexMailError::InvalidConfiguration => {
            StatusCode::NOT_FOUND
        }
        YandexMailError::PaymentRequired => StatusCode::PAYMENT_REQUIRED,
        YandexMailError::TooManyAttempts { retry_at } => {
            return super::pending_links::too_many_pending_links(error.to_string(), *retry_at);
        }
        YandexMailError::InvalidAttempt
        | YandexMailError::InvalidState
        | YandexMailError::InvalidIdentity => StatusCode::BAD_REQUEST,
        YandexMailError::OwnershipConflict => StatusCode::CONFLICT,
        _ => StatusCode::SERVICE_UNAVAILABLE,
    };
    plain_error(status, &error.to_string())
}
