use ai_billing_core::PlanTier;
use axum::http::StatusCode;
use axum::response::IntoResponse;
use chrono::NaiveDate;
use rox_user_id::user_id::RoxUserIdStr;
use scheduled_action_core::models::ActionPolicyError;
use scheduled_action_core::monthly_runs::RunCounts;
use scheduled_action_core::ports::RoutinePlans;
use serde_json::{Value, json};

use super::*;
use crate::axum_router::test::{FakeAuth, request};

struct Free;

impl RoutinePlans for Free {
    async fn plan(&self, _: &RoxUserIdStr<'static>) -> anyhow::Result<PlanTier> {
        Ok(PlanTier::Free)
    }
}

/// Counts the asking user's runs by the length of their id, so an answer for
/// another user would differ.
struct ByOwner;

#[async_trait::async_trait]
impl RunCounts for ByOwner {
    async fn count(&self, owner: &RoxUserIdStr<'static>, _: NaiveDate) -> anyhow::Result<u32> {
        Ok(u32::try_from(owner.as_ref().len())?)
    }
}

#[tokio::test]
async fn a_user_reads_their_own_runs() {
    let app: Router = monthly_runs_router(MonthlyRunsRouterState {
        runs: Arc::new(MonthlyRunCounter::new(Arc::new(ByOwner), Arc::new(Free))),
        authorization_state: RoxAuthorizationState::new(Arc::new(FakeAuth)),
    });
    let uri = "/scheduled-actions/monthly-runs";

    let (status, runs) = request(&app, "GET", uri, "stranger", Value::Null).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(runs["used"], "macro|stranger@rox.one".len());
    assert_eq!(runs["limit"], 10_000);
    assert_eq!(runs["freeRuns"], 10_000);
    assert!(runs["resetsAt"].as_str().unwrap().contains("-01T00:00:00"));

    let (status, _) = request(&app, "GET", uri, "nobody", Value::Null).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn a_run_past_the_limit_is_refused_with_a_code() {
    let refusal = ActionPolicyError::MonthlyRunsUsedUp {
        limit: 10_000,
        first: false,
    };
    let message = refusal.to_string();
    let response = ScheduledActionApiError::from(anyhow::Error::new(refusal)).into_response();
    assert_eq!(response.status(), StatusCode::PAYMENT_REQUIRED);
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    assert_eq!(
        serde_json::from_slice::<Value>(&bytes).unwrap(),
        json!({"code": "monthly_runs_used_up", "error": message})
    );
}
