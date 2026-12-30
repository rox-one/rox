//! Axum routers for what a person, or their team, consumed lately.

#[cfg(test)]
mod test;

use std::sync::Arc;

use axum::{
    Json, Router,
    extract::{FromRef, Query, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use chrono::Utc;
use entity_access_core::{models::OwnerTeamRole, ports::EntityAccessService};
use entity_access_inbound::axum_extractors::RoxUserTeamExtractorV2;
use model_error_response::ErrorResponse;
use rox_authorization_core::ports::RoxAuthorizationService;
use rox_authorization_inbound::{
    RoxAuthorizationExtractor, RoxAuthorizationState, UserOnly, is_in_person,
};
use serde::Deserialize;
use team_usage_core::{
    ports::RecentConsumptionService,
    recent::{OwnRecentConsumption, RecentPeriod, RecentWindow, TeamRecentConsumption},
    report::TeamConsumptionError,
};

/// Router state for the recent consumption endpoints.
pub struct RecentConsumptionRouterState<S, Eas, Auth> {
    /// Reads consumption.
    pub service: Arc<S>,
    /// Finds the caller's team and their role on it.
    pub entity_access_service: Arc<Eas>,
    /// Signs the caller in.
    pub authorization_state: RoxAuthorizationState<Auth>,
}

impl<S, Eas, Auth> Clone for RecentConsumptionRouterState<S, Eas, Auth> {
    fn clone(&self) -> Self {
        Self {
            service: self.service.clone(),
            entity_access_service: self.entity_access_service.clone(),
            authorization_state: self.authorization_state.clone(),
        }
    }
}

impl<S, Eas, Auth> FromRef<RecentConsumptionRouterState<S, Eas, Auth>> for Arc<Eas> {
    fn from_ref(state: &RecentConsumptionRouterState<S, Eas, Auth>) -> Self {
        state.entity_access_service.clone()
    }
}

impl<S, Eas, Auth> FromRef<RecentConsumptionRouterState<S, Eas, Auth>>
    for RoxAuthorizationState<Auth>
{
    fn from_ref(state: &RecentConsumptionRouterState<S, Eas, Auth>) -> Self {
        state.authorization_state.clone()
    }
}

/// Build the router, nested under `/user`: `GET /consumption`, for anyone
/// about themselves.
pub fn own_consumption_router<S, Eas, Auth, T>(
    state: RecentConsumptionRouterState<S, Eas, Auth>,
) -> Router<T>
where
    S: RecentConsumptionService,
    Eas: EntityAccessService,
    Auth: RoxAuthorizationService,
    T: Send + Sync + 'static,
{
    Router::new()
        .route(
            "/consumption",
            get(get_own_consumption_handler::<S, Eas, Auth>),
        )
        .with_state(state)
}

/// Build the router, nested under `/team`: `GET /consumption/recent`, for the
/// owner.
pub fn team_recent_consumption_router<S, Eas, Auth, T>(
    state: RecentConsumptionRouterState<S, Eas, Auth>,
) -> Router<T>
where
    S: RecentConsumptionService,
    Eas: EntityAccessService,
    Auth: RoxAuthorizationService,
    T: Send + Sync + 'static,
{
    Router::new()
        .route(
            "/consumption/recent",
            get(get_team_recent_consumption_handler::<S, Eas, Auth>),
        )
        .with_state(state)
}

/// How far back to look.
#[derive(Debug, Clone, Copy, Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
pub struct RecentConsumptionQuery {
    /// The last 24 hours, 7 days or 30 days, up to now.
    #[param(inline)]
    window: RecentWindow,
}

/// What the caller consumed lately, by hour or day and by resource, with cost
/// at model prices. It counts their usage on every team and on none. Only the
/// person themselves gets it, not a program with their credential.
#[utoipa::path(
    get,
    tag = "user",
    operation_id = "get_own_consumption",
    path = "/user/consumption",
    params(RecentConsumptionQuery),
    responses(
        (status = 200, body = OwnRecentConsumption),
        (status = 400, body = ErrorResponse),
        (status = 401, body = ErrorResponse),
        (status = 403, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
        (status = 503, body = ErrorResponse, description = "The window is too long to add up in time"),
    )
)]
#[tracing::instrument(err, skip_all, fields(window = ?query.window))]
pub async fn get_own_consumption_handler<S, Eas, Auth>(
    user: RoxAuthorizationExtractor<Auth, UserOnly>,
    State(state): State<RecentConsumptionRouterState<S, Eas, Auth>>,
    Query(query): Query<RecentConsumptionQuery>,
    headers: HeaderMap,
) -> Result<Response, RecentConsumptionApiError>
where
    S: RecentConsumptionService,
    Eas: EntityAccessService,
    Auth: RoxAuthorizationService,
{
    if !is_in_person(&user.authorization, &headers) {
        return Err(RecentConsumptionApiError::NotInPerson);
    }
    let report = state
        .service
        .own_consumption(
            user.authorization.rox_user_id,
            RecentPeriod::new(query.window, Utc::now()),
        )
        .await?;
    Ok(not_stored(Json(report)))
}

/// What the caller's own team consumed lately, by hour or day, by resource and
/// by person. Only the team's owner, signed in themselves, gets it: it names
/// people and what each of them used.
#[utoipa::path(
    get,
    tag = "team",
    operation_id = "get_team_recent_consumption",
    path = "/team/consumption/recent",
    params(RecentConsumptionQuery),
    responses(
        (status = 200, body = TeamRecentConsumption),
        (status = 400, body = ErrorResponse),
        (status = 401, body = ErrorResponse),
        (status = 403, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
        (status = 503, body = ErrorResponse, description = "The window is too long to add up in time"),
    )
)]
#[tracing::instrument(err, skip_all, fields(window = ?query.window))]
pub async fn get_team_recent_consumption_handler<S, Eas, Auth>(
    authorization: RoxAuthorizationExtractor<Auth, UserOnly>,
    team: RoxUserTeamExtractorV2<OwnerTeamRole, Eas, Auth>,
    State(state): State<RecentConsumptionRouterState<S, Eas, Auth>>,
    Query(query): Query<RecentConsumptionQuery>,
    headers: HeaderMap,
) -> Result<Response, RecentConsumptionApiError>
where
    S: RecentConsumptionService,
    Eas: EntityAccessService,
    Auth: RoxAuthorizationService,
{
    if !is_in_person(&authorization.authorization, &headers) {
        return Err(RecentConsumptionApiError::NotInPerson);
    }
    let report = state
        .service
        .team_consumption(
            team.entity_access_receipt,
            RecentPeriod::new(query.window, Utc::now()),
        )
        .await?;
    Ok(not_stored(Json(report)))
}

fn not_stored(report: impl IntoResponse) -> Response {
    let mut response = report.into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

/// HTTP response mapping for recent consumption errors.
#[derive(Debug, thiserror::Error)]
pub enum RecentConsumptionApiError {
    /// An agent, an API key or another program asked.
    #[error("only a person signed in themselves can see what was consumed")]
    NotInPerson,
    /// The service failed.
    #[error(transparent)]
    Service(#[from] TeamConsumptionError),
}

impl IntoResponse for RecentConsumptionApiError {
    fn into_response(self) -> Response {
        let (status_code, message) = match &self {
            Self::NotInPerson => (StatusCode::FORBIDDEN, self.to_string()),
            Self::Service(TeamConsumptionError::TooSlow) => {
                (StatusCode::SERVICE_UNAVAILABLE, self.to_string())
            }
            Self::Service(error @ TeamConsumptionError::Internal(_)) => {
                tracing::error!(error = ?error, "recent consumption internal server error");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "internal server error".to_string(),
                )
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
