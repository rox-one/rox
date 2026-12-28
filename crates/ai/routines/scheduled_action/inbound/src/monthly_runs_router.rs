//! How many of the month's runs a user used, over HTTP.

use std::sync::Arc;

use axum::extract::{FromRef, State};
use axum::routing::get;
use axum::{Json, Router};
use chrono::Utc;
use rox_authorization_core::ports::RoxAuthorizationService;
use rox_authorization_inbound::{RoxAuthorizationExtractor, RoxAuthorizationState, UserOrInternal};
use scheduled_action_core::monthly_runs::{MonthlyRunCounter, MonthlyRuns};

use crate::axum_router::ScheduledActionApiError;

#[cfg(test)]
mod test;

pub struct MonthlyRunsRouterState<Auth> {
    pub runs: Arc<MonthlyRunCounter>,
    pub authorization_state: RoxAuthorizationState<Auth>,
}

impl<Auth> Clone for MonthlyRunsRouterState<Auth> {
    fn clone(&self) -> Self {
        Self {
            runs: Arc::clone(&self.runs),
            authorization_state: self.authorization_state.clone(),
        }
    }
}

impl<Auth> FromRef<MonthlyRunsRouterState<Auth>> for RoxAuthorizationState<Auth> {
    fn from_ref(state: &MonthlyRunsRouterState<Auth>) -> Self {
        state.authorization_state.clone()
    }
}

pub fn monthly_runs_router<Auth, St>(state: MonthlyRunsRouterState<Auth>) -> Router<St>
where
    Auth: RoxAuthorizationService,
    St: Send + Sync,
{
    Router::new()
        .route("/scheduled-actions/monthly-runs", get(monthly_runs::<Auth>))
        .with_state(state)
}

#[utoipa::path(
    get,
    path = "/scheduled-actions/monthly-runs",
    tag = "scheduled actions",
    operation_id = "get_monthly_runs",
    responses(
        (status = 200, body = MonthlyRuns),
        (status = 401, body = String),
        (status = 500, body = String),
    )
)]
/// How many runs the user's automations started this month, and how many
/// their plan allows.
pub async fn monthly_runs<Auth>(
    State(state): State<MonthlyRunsRouterState<Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOrInternal>,
) -> Result<Json<MonthlyRuns>, ScheduledActionApiError>
where
    Auth: RoxAuthorizationService,
{
    let runs = state
        .runs
        .this_month(&user.authorization.user.rox_user_id, Utc::now())
        .await?;
    Ok(Json(runs))
}
