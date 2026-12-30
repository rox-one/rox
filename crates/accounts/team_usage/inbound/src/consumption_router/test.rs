use std::sync::Mutex;

use axum::{body::Body, http::Request};
use chrono::DateTime;
use entity_access_core::models::{EntityAccessReceipt, TeamRole};
use team_usage_core::report::ReportRows;
use tower::ServiceExt;

use super::*;
use crate::fakes::{FakeAuthorization, FakeEntityAccessService, TEAM_ID, get_as};

const DECEMBER: &str = "/consumption?from=2026-12-01&to=2026-12-28";

/// Keeps the team and days it was asked for.
#[derive(Default)]
struct FakeService(Mutex<Vec<(String, NaiveDate, NaiveDate)>>);

impl TeamConsumptionService for FakeService {
    async fn team_consumption(
        &self,
        team: EntityAccessReceipt<OwnerTeamRole>,
        period: ReportPeriod,
        now: DateTime<Utc>,
    ) -> Result<TeamConsumption, TeamConsumptionError> {
        self.0.lock().unwrap().push((
            team.entity().entity_id.to_string(),
            period.from(),
            period.to(),
        ));
        Ok(TeamConsumption::new(period, now, ReportRows::default()))
    }
}

/// The answer to a caller with `role` on their team, and what the service was
/// asked for.
async fn ask(
    role: TeamRole,
    request: axum::http::request::Builder,
) -> (Response, Vec<(String, NaiveDate, NaiveDate)>) {
    let service = Arc::new(FakeService::default());
    let router: Router = team_consumption_router(TeamConsumptionRouterState {
        service: service.clone(),
        entity_access_service: Arc::new(FakeEntityAccessService(role)),
        authorization_state: RoxAuthorizationState::new(Arc::new(FakeAuthorization)),
    });
    let response = router
        .oneshot(request.body(Body::empty()).unwrap())
        .await
        .unwrap();
    let asked = service.0.lock().unwrap().clone();
    (response, asked)
}

#[tokio::test]
async fn the_owner_gets_their_own_team_for_the_days_they_chose() {
    let (response, asked) = ask(TeamRole::Owner, get_as("session", DECEMBER)).await;

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    let day = |day| NaiveDate::from_ymd_opt(2026, 12, day).unwrap();
    assert_eq!(asked, [(TEAM_ID.to_string(), day(1), day(28))]);
}

#[tokio::test]
async fn a_team_named_in_the_request_changes_nothing() {
    let other = format!("{DECEMBER}&team_id={}", uuid::Uuid::from_u128(43));
    let (_, asked) = ask(TeamRole::Owner, get_as("session", &other)).await;

    assert_eq!(asked[0].0, TEAM_ID.to_string());
}

#[tokio::test]
async fn admins_members_and_strangers_are_refused() {
    for role in [TeamRole::Admin, TeamRole::Member] {
        let (response, asked) = ask(role, get_as("session", DECEMBER)).await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED, "{role:?}");
        assert!(asked.is_empty());
    }
    let (response, asked) = ask(TeamRole::Owner, Request::get(DECEMBER)).await;
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    assert!(asked.is_empty());
}

#[tokio::test]
async fn a_program_with_the_owners_credential_is_refused() {
    let code_mode =
        get_as("session", DECEMBER).header(rox_authorization_inbound::CODE_EXECUTION_HEADER, "1");
    for (program, request) in [
        ("an agent", get_as("agent", DECEMBER)),
        ("an SDK or MCP client", get_as("sdk", DECEMBER)),
        ("an API key", get_as("key", DECEMBER)),
        ("code mode", code_mode),
    ] {
        let (response, asked) = ask(TeamRole::Owner, request).await;
        assert_eq!(response.status(), StatusCode::FORBIDDEN, "{program}");
        assert!(asked.is_empty(), "{program}");
    }
}

#[tokio::test]
async fn a_period_that_makes_no_sense_is_refused() {
    for uri in [
        "/consumption",
        "/consumption?from=2026-12-02&to=2026-12-01",
        "/consumption?from=2024-01-01&to=2026-12-01",
        "/consumption?from=2026-02-30&to=2026-03-01",
        "/consumption?from=9999-01-01&to=9999-01-02",
    ] {
        let (response, asked) = ask(TeamRole::Owner, get_as("session", uri)).await;
        assert_eq!(response.status(), StatusCode::BAD_REQUEST, "{uri}");
        assert!(asked.is_empty(), "{uri}");
    }
}
