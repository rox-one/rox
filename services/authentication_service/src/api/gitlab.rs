//! A person's own GitLab account, connected with an access token, and the open
//! work in it.
//!
//! The token is never readable again through this API.

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
};
use gitlab_core::models::{GitlabConnection, GitlabError, GitlabIssues, GitlabMergeRequests};
use rox_authorization_inbound::{RoxAuthorizationExtractor, UserOnly};
use upstream_error::UpstreamErrorResponse;
use utoipa::ToSchema;

use crate::api::context::{ApiContext, AuthorizationService};

type Caller = RoxAuthorizationExtractor<AuthorizationService, UserOnly>;

/// Routes under `/gitlab`.
pub fn router() -> Router<ApiContext> {
    Router::new()
        .route(
            "/connection",
            get(get_connection_handler)
                .put(put_connection_handler)
                .delete(delete_connection_handler),
        )
        .route("/merge_requests", get(merge_requests_handler))
        .route("/issues", get(issues_handler))
}

/// The caller's GitLab connection.
#[derive(Debug, serde::Serialize, serde::Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct GitlabConnectionResponse {
    /// The connected account; `null` when none is.
    pub connection: Option<GitlabConnection>,
}

/// The GitLab and the access token to connect.
#[derive(serde::Serialize, serde::Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PutGitlabConnectionRequest {
    /// The address of the GitLab, such as `gitlab.com`. Any page of it works.
    pub host: String,
    /// An access token with the `read_api` scope.
    pub token: String,
}

/// What went wrong, for a client to say what to do.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum GitlabErrorCode {
    /// No GitLab account is connected.
    NotConnected,
    /// The address is not a public `https` address.
    InvalidHost,
    /// The value cannot be an access token.
    MalformedToken,
    /// GitLab does not take the token: mistyped, expired or revoked.
    TokenRefused,
    /// The token lacks the `read_api` scope.
    MissingScope,
    /// What answers at the address is not GitLab.
    NotGitlab,
    /// The failure is Rox's own.
    Internal,
}

/// A failed GitLab request.
#[derive(Debug, serde::Serialize, serde::Deserialize, ToSchema)]
pub struct GitlabErrorResponse {
    /// Which failure it is.
    pub code: GitlabErrorCode,
    /// The same in words.
    pub message: String,
}

/// [`GitlabError`] as an HTTP answer.
#[derive(Debug, thiserror::Error)]
#[error(transparent)]
pub struct GitlabApiError(#[from] GitlabError);

impl IntoResponse for GitlabApiError {
    fn into_response(self) -> Response {
        let (status, code) = match &self.0 {
            GitlabError::NotConnected => (StatusCode::NOT_FOUND, GitlabErrorCode::NotConnected),
            GitlabError::InvalidHost => (StatusCode::BAD_REQUEST, GitlabErrorCode::InvalidHost),
            GitlabError::MalformedToken => {
                (StatusCode::BAD_REQUEST, GitlabErrorCode::MalformedToken)
            }
            // Never 401: clients take that for the end of the Rox session.
            GitlabError::TokenRefused => (
                StatusCode::PRECONDITION_REQUIRED,
                GitlabErrorCode::TokenRefused,
            ),
            GitlabError::MissingScope => (
                StatusCode::PRECONDITION_REQUIRED,
                GitlabErrorCode::MissingScope,
            ),
            GitlabError::NotGitlab => {
                (StatusCode::UNPROCESSABLE_ENTITY, GitlabErrorCode::NotGitlab)
            }
            GitlabError::Upstream(error) => return error.into_response(),
            GitlabError::Internal(error) => {
                tracing::error!(error = ?error, "gitlab request failed");
                (StatusCode::INTERNAL_SERVER_ERROR, GitlabErrorCode::Internal)
            }
        };
        let message = self.0.to_string();
        (status, Json(GitlabErrorResponse { code, message })).into_response()
    }
}

/// The caller's GitLab connection, as stored. Does not ask GitLab.
#[utoipa::path(
    get,
    path = "/gitlab/connection",
    operation_id = "get_gitlab_connection",
    responses(
        (status = 200, body = GitlabConnectionResponse),
        (status = 401, body = String),
        (status = 403, body = shared_types::response::ErrorResponse),
        (status = 500, body = GitlabErrorResponse),
    )
)]
#[tracing::instrument(skip_all, err, fields(fusionauth_user_id = %caller.authorization.user_context.fusion_user_id))]
pub async fn get_connection_handler(
    State(ctx): State<ApiContext>,
    caller: Caller,
) -> Result<Json<GitlabConnectionResponse>, GitlabApiError> {
    let connection = ctx
        .gitlab
        .connection(&caller.authorization.rox_user_id)
        .await?;
    Ok(Json(GitlabConnectionResponse { connection }))
}

/// Connects a GitLab account, or replaces its token. The token is tried first,
/// so a refused one changes nothing.
#[utoipa::path(
    put,
    path = "/gitlab/connection",
    operation_id = "put_gitlab_connection",
    request_body = PutGitlabConnectionRequest,
    responses(
        (status = 200, body = GitlabConnectionResponse),
        (status = 400, description = "The address or the token is malformed", body = GitlabErrorResponse),
        (status = 401, body = String),
        (status = 403, body = shared_types::response::ErrorResponse),
        (status = 422, description = "The address is not a GitLab", body = GitlabErrorResponse),
        (status = 428, description = "GitLab refuses the token, or it lacks the scope", body = GitlabErrorResponse),
        (status = 500, body = GitlabErrorResponse),
        (status = 502, body = UpstreamErrorResponse),
        (status = 503, body = UpstreamErrorResponse),
    )
)]
// The body is skipped: it holds the token.
#[tracing::instrument(skip_all, err, fields(fusionauth_user_id = %caller.authorization.user_context.fusion_user_id))]
pub async fn put_connection_handler(
    State(ctx): State<ApiContext>,
    caller: Caller,
    Json(request): Json<PutGitlabConnectionRequest>,
) -> Result<Json<GitlabConnectionResponse>, GitlabApiError> {
    let connection = ctx
        .gitlab
        .connect(
            &caller.authorization.rox_user_id,
            &request.host,
            &request.token,
        )
        .await?;
    Ok(Json(GitlabConnectionResponse {
        connection: Some(connection),
    }))
}

/// Forgets the caller's GitLab connection. Does not revoke the token in
/// GitLab; succeeds when there was none.
#[utoipa::path(
    delete,
    path = "/gitlab/connection",
    operation_id = "delete_gitlab_connection",
    responses(
        (status = 200, body = GitlabConnectionResponse),
        (status = 401, body = String),
        (status = 403, body = shared_types::response::ErrorResponse),
        (status = 500, body = GitlabErrorResponse),
    )
)]
#[tracing::instrument(skip_all, err, fields(fusionauth_user_id = %caller.authorization.user_context.fusion_user_id))]
pub async fn delete_connection_handler(
    State(ctx): State<ApiContext>,
    caller: Caller,
) -> Result<Json<GitlabConnectionResponse>, GitlabApiError> {
    ctx.gitlab
        .disconnect(&caller.authorization.rox_user_id)
        .await?;
    Ok(Json(GitlabConnectionResponse { connection: None }))
}

/// Open merge requests the caller wrote, is assigned to or reviews, last
/// changed first.
#[utoipa::path(
    get,
    path = "/gitlab/merge_requests",
    operation_id = "list_gitlab_merge_requests",
    responses(
        (status = 200, body = GitlabMergeRequests),
        (status = 401, body = String),
        (status = 403, body = shared_types::response::ErrorResponse),
        (status = 404, description = "No GitLab account is connected", body = GitlabErrorResponse),
        (status = 428, description = "GitLab refuses the stored token", body = GitlabErrorResponse),
        (status = 500, body = GitlabErrorResponse),
        (status = 502, body = UpstreamErrorResponse),
        (status = 503, body = UpstreamErrorResponse),
    )
)]
#[tracing::instrument(skip_all, err, fields(fusionauth_user_id = %caller.authorization.user_context.fusion_user_id))]
pub async fn merge_requests_handler(
    State(ctx): State<ApiContext>,
    caller: Caller,
) -> Result<Json<GitlabMergeRequests>, GitlabApiError> {
    Ok(Json(
        ctx.gitlab
            .merge_requests(&caller.authorization.rox_user_id)
            .await?,
    ))
}

/// Open issues assigned to the caller, last changed first.
#[utoipa::path(
    get,
    path = "/gitlab/issues",
    operation_id = "list_gitlab_issues",
    responses(
        (status = 200, body = GitlabIssues),
        (status = 401, body = String),
        (status = 403, body = shared_types::response::ErrorResponse),
        (status = 404, description = "No GitLab account is connected", body = GitlabErrorResponse),
        (status = 428, description = "GitLab refuses the stored token", body = GitlabErrorResponse),
        (status = 500, body = GitlabErrorResponse),
        (status = 502, body = UpstreamErrorResponse),
        (status = 503, body = UpstreamErrorResponse),
    )
)]
#[tracing::instrument(skip_all, err, fields(fusionauth_user_id = %caller.authorization.user_context.fusion_user_id))]
pub async fn issues_handler(
    State(ctx): State<ApiContext>,
    caller: Caller,
) -> Result<Json<GitlabIssues>, GitlabApiError> {
    Ok(Json(
        ctx.gitlab.issues(&caller.authorization.rox_user_id).await?,
    ))
}
