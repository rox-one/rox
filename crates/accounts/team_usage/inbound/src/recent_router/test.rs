use std::sync::Mutex;

use axum::{body::Body, http::Request};
use entity_access_core::models::{EntityAccessReceipt, TeamRole};
use rox_user_id::user_id::RoxUserIdStr;
use team_usage_core::recent::TeamRecentRows;
use tower::ServiceExt;

use super::*;
use crate::fakes::{FakeAuthorization, FakeEntityAccessService, TEAM_ID, USER_ID, get_as};

const OWN: &str = "/user/consumption?window=30d";
const TEAM: &str = "/team/consumption/recent?window=24h";

/// Keeps whose window it was asked for.
#[derive(Default)]
struct FakeService {
    asked: Mutex<Vec<(String, RecentWindow)>>,
    too_slow: bool,
}

impl FakeService {
    fn answer<T>(
        &self,
        whose: String,
        period: RecentPeriod,
        report: T,
    ) -> Result<T, TeamConsumptionError> {
        self.asked.lock().unwrap().push((whose, period.window()));
        if self.too_slow {
            return Err(TeamConsumptionError::TooSlow);
        }
        Ok(report)
    }
}

impl RecentConsumptionService for FakeService {
    async fn own_consumption(
        &self,
        person: RoxUserIdStr<'static>,
        period: RecentPeriod,
    ) -> Result<OwnRecentConsumption, TeamConsumptionError> {
        let report = OwnRecentConsumption::new(period, Vec::new());
        self.answer(person.as_ref().to_owned(), period, report)
    }

    async fn team_consumption(
        &self,
        team: EntityAccessReceipt<OwnerTeamRole>,
        period: RecentPeriod,
    ) -> Result<TeamRecentConsumption, TeamConsumptionError> {
        let report = TeamRecentConsumption::new(period, TeamRecentRows::default());
        self.answer(team.entity().entity_id.to_string(), period, report)
    }
}

/// The answer to a caller with `role` on their team, and what the service was
/// asked for.
async fn ask(
    service: FakeService,
    role: TeamRole,
    request: axum::http::request::Builder,
) -> (Response, Vec<(String, RecentWindow)>) {
    let service = Arc::new(service);
    let state = RecentConsumptionRouterState {
        service: service.clone(),
        entity_access_service: Arc::new(FakeEntityAccessService(role)),
        authorization_state: RoxAuthorizationState::new(Arc::new(FakeAuthorization)),
    };
    let router: Router = Router::new()
        .nest("/user", own_consumption_router(state.clone()))
        .nest("/team", team_recent_consumption_router(state));
    let response = router
        .oneshot(request.body(Body::empty()).unwrap())
        .await
        .unwrap();
    let asked = service.asked.lock().unwrap().clone();
    (response, asked)
}

#[tokio::test]
async fn anyone_gets_their_own_whoever_the_request_names() {
    for uri in [OWN, &format!("{OWN}&user_id=macro|other@example.com")] {
        let uri = uri.replace('|', "%7C");
        let (response, asked) = ask(
            FakeService::default(),
            TeamRole::Member,
            get_as("session", &uri),
        )
        .await;

        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
        assert_eq!(asked, [(USER_ID.to_owned(), RecentWindow::Month)]);
    }
}

#[tokio::test]
async fn only_the_owner_gets_the_team() {
    let (response, asked) = ask(
        FakeService::default(),
        TeamRole::Owner,
        get_as("session", TEAM),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    assert_eq!(asked, [(TEAM_ID.to_string(), RecentWindow::Day)]);

    for role in [TeamRole::Admin, TeamRole::Member] {
        let (response, asked) = ask(FakeService::default(), role, get_as("session", TEAM)).await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED, "{role:?}");
        assert!(asked.is_empty());
    }
}

#[tokio::test]
async fn strangers_and_programs_are_refused() {
    for uri in [OWN, TEAM] {
        let code_mode =
            get_as("session", uri).header(rox_authorization_inbound::CODE_EXECUTION_HEADER, "1");
        for (caller, request, status) in [
            ("a stranger", Request::get(uri), StatusCode::UNAUTHORIZED),
            ("an agent", get_as("agent", uri), StatusCode::FORBIDDEN),
            ("an SDK", get_as("sdk", uri), StatusCode::FORBIDDEN),
            ("an API key", get_as("key", uri), StatusCode::FORBIDDEN),
            ("code mode", code_mode, StatusCode::FORBIDDEN),
        ] {
            let (response, asked) = ask(FakeService::default(), TeamRole::Owner, request).await;
            assert_eq!(response.status(), status, "{caller} at {uri}");
            assert!(asked.is_empty(), "{caller} at {uri}");
        }
    }
}

#[tokio::test]
async fn an_unknown_window_is_refused() {
    for uri in ["/user/consumption", "/user/consumption?window=1y"] {
        let (response, asked) = ask(
            FakeService::default(),
            TeamRole::Owner,
            get_as("session", uri),
        )
        .await;
        assert_eq!(response.status(), StatusCode::BAD_REQUEST, "{uri}");
        assert!(asked.is_empty(), "{uri}");
    }
}

#[tokio::test]
async fn a_slow_read_says_so() {
    for uri in [OWN, TEAM] {
        let service = FakeService {
            too_slow: true,
            ..FakeService::default()
        };
        let (response, _) = ask(service, TeamRole::Owner, get_as("session", uri)).await;
        assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE, "{uri}");
    }
}
