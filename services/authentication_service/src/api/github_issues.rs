use axum::{
    Json, Router,
    extract::{self, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::post,
};
use github_core::{
    models::{GithubError, SearchGithubIssuesRequest, SearchGithubIssuesResponse},
    ports::GithubLinkService,
};
use rox_authorization_inbound::{RoxAuthorizationExtractor, UserOrInternal};
use shared_types::response::ErrorResponse;
use upstream_error::UpstreamErrorResponse;

use crate::api::context::{ApiContext, AuthorizationService};

#[derive(thiserror::Error, Debug)]
pub enum SearchGithubIssuesError {
    #[error(transparent)]
    Github(#[from] GithubError),
}

impl IntoResponse for SearchGithubIssuesError {
    fn into_response(self) -> Response {
        let (status_code, message) = match self {
            Self::Github(GithubError::NoLinkFound) => {
                (StatusCode::NOT_FOUND, "no github link found")
            }
            Self::Github(GithubError::ReauthenticationRequired) => (
                StatusCode::PRECONDITION_REQUIRED,
                "reauthentication required",
            ),
            Self::Github(GithubError::RepositoryUnavailable) => (
                StatusCode::FORBIDDEN,
                "none of the repositories can be read with this github account",
            ),
            Self::Github(GithubError::InvalidIssueSearch) => (
                StatusCode::UNPROCESSABLE_ENTITY,
                "invalid repositories for an issue search",
            ),
            Self::Github(GithubError::Upstream(error)) => return error.into_response(),
            Self::Github(error) => {
                tracing::error!(error=?error, "failed to search GitHub issues");
                (StatusCode::INTERNAL_SERVER_ERROR, "internal error")
            }
        };

        (
            status_code,
            Json(ErrorResponse {
                message: message.into(),
            }),
        )
            .into_response()
    }
}

pub fn router() -> Router<ApiContext> {
    Router::new().route("/search", post(search_handler))
}

/// Searches GitHub issues across the named repositories, newest change first,
/// as the authenticated user sees them. Repositories the user cannot see are
/// left out, and no repositories is an empty answer.
#[utoipa::path(
    post,
    path = "/github_issues/search",
    operation_id = "search_github_issues",
    request_body = SearchGithubIssuesRequest,
    responses(
        (status = 200, body = SearchGithubIssuesResponse),
        (status = 401, body = ErrorResponse),
        (status = 403, description = "None of the repositories can be read", body = ErrorResponse),
        (status = 404, description = "No GitHub link", body = ErrorResponse),
        (status = 422, description = "Too many or malformed repositories", body = ErrorResponse),
        (status = 428, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
        (status = 502, body = UpstreamErrorResponse),
        (status = 503, body = UpstreamErrorResponse),
    )
)]
#[tracing::instrument(skip(ctx, authorization, request), fields(fusionauth_user_id = %authorization.authorization.user.user_context.fusion_user_id), err)]
pub async fn search_handler(
    State(ctx): State<ApiContext>,
    authorization: RoxAuthorizationExtractor<AuthorizationService, UserOrInternal>,
    extract::Json(request): extract::Json<SearchGithubIssuesRequest>,
) -> Result<Json<SearchGithubIssuesResponse>, SearchGithubIssuesError> {
    let response = ctx
        .github_link_service
        .search_issues(&authorization.authorization.user.rox_user_id, request)
        .await?;

    Ok(Json(response))
}
