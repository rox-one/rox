use std::sync::{Arc, Mutex};

use axum::{
    Router,
    body::Body,
    http::{Request, header::CONTENT_LENGTH},
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use model_user::UserContext;
use rootcause::Report;
use rox_user_id::{
    lowercased::Lowercase,
    user_id::{RoxUserId, RoxUserIdStr},
};
use service_urls::AppServiceUrl;
use tokio::sync::Notify;
use tower::util::ServiceExt;
use uuid::Uuid;
use {
    entity_access_core::models::AccessError, entity_access_core::models::AccessLevel,
    entity_access_core::models::BotAccessScope, entity_access_core::models::BotId,
    entity_access_core::models::CallChannelInfo, entity_access_core::models::EntityAccessReceipt,
    entity_access_core::models::EntityPermission, entity_access_core::models::EntityType,
    entity_access_core::models::RequiredPermission, entity_access_core::models::TeamRole,
    entity_access_core::models::UserTeamInfo, entity_access_core::ports::EntityAccessService,
};
use {
    rox_authorization_core::models::InternalIdentityClaims,
    rox_authorization_core::models::RoxAuthorizationError,
    rox_authorization_core::ports::RoxAuthorizationService,
    rox_authorization_inbound::RoxAuthorizationState,
};

use github_core::{
    models::{
        GithubError, GithubInstallationAccessToken, InstallationState, ValidatedGithubWebhookEvent,
    },
    ports::GithubSyncService,
};

use super::{
    GithubSyncRouterState, GithubWebhookEventExtractor, github_sync_router,
    github_webhook_event_handler, MAX_GITHUB_WEBHOOK_BODY_BYTES,
};

const USER_ID: &str = "macro|github-installer@example.com";

#[derive(Clone)]
struct TestAuthorizationService;

impl RoxAuthorizationService for TestAuthorizationService {
    async fn authorize(&self, jwt: &str) -> Result<UserContext, Report<RoxAuthorizationError>> {
        if jwt != "valid" {
            return Err(Report::new(RoxAuthorizationError::InvalidCredentials));
        }

        Ok(UserContext {
            user_id: USER_ID.to_string(),
            fusion_user_id: "fusion-github-installer".to_string(),
            permissions: None,
            organization_id: None,
        })
    }

    async fn authorize_identity(
        &self,
        jwt: &str,
    ) -> Result<rox_authorization_core::models::ValidatedCredential, Report<RoxAuthorizationError>>
    {
        self.authorize(jwt)
            .await
            .map(rox_authorization_core::models::ValidatedCredential::session)
    }

    async fn authorize_internal(
        &self,
        _provided_key: &str,
        _claims: InternalIdentityClaims,
    ) -> Result<Option<UserContext>, Report<RoxAuthorizationError>> {
        Err(Report::new(RoxAuthorizationError::InvalidCredentials))
    }
}

#[derive(Clone, Copy)]
struct TestEntityAccessService {
    team_id: Option<Uuid>,
}

impl EntityAccessService for TestEntityAccessService {
    async fn generate_entity_access_receipt<T: RequiredPermission>(
        &self,
        _user_id: &RoxUserId<Lowercase<'_>>,
        _user_org_id: Option<i64>,
        _entity_id: &str,
        _entity_type: EntityType,
    ) -> Result<EntityAccessReceipt<T>, AccessError> {
        Err(AccessError::internal("test access failure"))
    }

    async fn generate_bot_entity_access_receipt<T: RequiredPermission>(
        &self,
        _bot_id: BotId,
        _scope: BotAccessScope,
        _entity_id: &str,
        _entity_type: EntityType,
    ) -> Result<EntityAccessReceipt<T>, AccessError> {
        Err(AccessError::internal("test access failure"))
    }

    async fn get_access_level(
        &self,
        _user_id: Option<&RoxUserId<Lowercase<'_>>>,
        _entity_id: &str,
        _entity_type: EntityType,
    ) -> Result<Option<AccessLevel>, AccessError> {
        Err(AccessError::internal("test access failure"))
    }

    async fn check_access(
        &self,
        _user_id: Option<&RoxUserId<Lowercase<'_>>>,
        _entity_id: &str,
        _entity_type: EntityType,
        _required_level: AccessLevel,
    ) -> Result<AccessLevel, AccessError> {
        Err(AccessError::internal("test access failure"))
    }

    async fn check_public_access(
        &self,
        _entity_id: &str,
        _entity_type: EntityType,
        _required_level: AccessLevel,
    ) -> Result<AccessLevel, AccessError> {
        Err(AccessError::internal("test access failure"))
    }

    async fn get_entity_permission(
        &self,
        _user_id: Option<&RoxUserId<Lowercase<'_>>>,
        _entity_id: &str,
        _entity_type: EntityType,
        _user_org_id: Option<i64>,
    ) -> Result<EntityPermission, AccessError> {
        Err(AccessError::internal("test access failure"))
    }

    async fn get_crm_entity_permission_with_team(
        &self,
        _user_id: Option<&RoxUserId<Lowercase<'_>>>,
        _entity_id: &str,
        _entity_type: EntityType,
    ) -> Result<(EntityPermission, Uuid, TeamRole), AccessError> {
        Err(AccessError::internal("test access failure"))
    }

    async fn get_users_by_entity(
        &self,
        _entity_id: &str,
        _entity_type: EntityType,
    ) -> Result<Vec<RoxUserIdStr<'static>>, AccessError> {
        Err(AccessError::internal("test access failure"))
    }

    async fn get_call_channel(
        &self,
        _call_id: &Uuid,
    ) -> Result<Option<CallChannelInfo>, AccessError> {
        Err(AccessError::internal("test access failure"))
    }

    async fn get_call_channel_by_channel_id(
        &self,
        _channel_id: &Uuid,
    ) -> Result<Option<CallChannelInfo>, AccessError> {
        Err(AccessError::internal("test access failure"))
    }

    async fn get_user_team(
        &self,
        _user_id: &RoxUserId<Lowercase<'_>>,
    ) -> Result<Option<UserTeamInfo>, AccessError> {
        Ok(self.team_id.map(|team_id| UserTeamInfo {
            team_id,
            role: TeamRole::Member,
        }))
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct BeginCall {
    rox_user_id: String,
    team_id: Option<Uuid>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct CompleteCall {
    state: String,
    code: Option<String>,
    installation_id: Option<u64>,
    setup_action: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct WebhookValidationCall {
    event_type: String,
    signature: String,
    body: Vec<u8>,
}

struct MockGithubSyncService {
    begin_calls: Arc<Mutex<Vec<BeginCall>>>,
    complete_calls: Arc<Mutex<Vec<CompleteCall>>>,
    webhook_validation_calls: Arc<Mutex<Vec<WebhookValidationCall>>>,
    block_webhook_processing: bool,
    webhook_started: Notify,
    webhook_released: Notify,
    webhook_finished: Notify,
}

impl MockGithubSyncService {
    fn new() -> Self {
        Self::new_with_blocked_webhook(false)
    }

    fn new_with_blocked_webhook(block_webhook_processing: bool) -> Self {
        Self {
            begin_calls: Arc::new(Mutex::new(Vec::new())),
            complete_calls: Arc::new(Mutex::new(Vec::new())),
            webhook_validation_calls: Arc::new(Mutex::new(Vec::new())),
            block_webhook_processing,
            webhook_started: Notify::new(),
            webhook_released: Notify::new(),
            webhook_finished: Notify::new(),
        }
    }

    fn begin_calls(&self) -> Vec<BeginCall> {
        self.begin_calls.lock().unwrap().clone()
    }

    fn complete_calls(&self) -> Vec<CompleteCall> {
        self.complete_calls.lock().unwrap().clone()
    }

    fn webhook_validation_calls(&self) -> Vec<WebhookValidationCall> {
        self.webhook_validation_calls.lock().unwrap().clone()
    }
}

impl GithubSyncService for MockGithubSyncService {
    async fn validate_webhook_event(
        &self,
        event_type: &str,
        signature: &str,
        body: &[u8],
    ) -> Result<ValidatedGithubWebhookEvent, GithubError> {
        self.webhook_validation_calls
            .lock()
            .unwrap()
            .push(WebhookValidationCall {
                event_type: event_type.to_owned(),
                signature: signature.to_owned(),
                body: body.to_vec(),
            });

        Ok(ValidatedGithubWebhookEvent::new(
            event_type.to_owned(),
            serde_json::json!({}),
        ))
    }

    async fn process_webhook_event(
        &self,
        _webhook_event: &ValidatedGithubWebhookEvent,
    ) -> Result<(), GithubError> {
        self.webhook_started.notify_one();
        if self.block_webhook_processing {
            self.webhook_released.notified().await;
        }
        self.webhook_finished.notify_one();
        Ok(())
    }

    async fn begin_installation_setup(
        &self,
        rox_user_id: &RoxUserIdStr<'_>,
        team_id: Option<Uuid>,
    ) -> Result<String, GithubError> {
        self.begin_calls.lock().unwrap().push(BeginCall {
            rox_user_id: rox_user_id.to_string(),
            team_id,
        });
        Ok("https://github.com/apps/my-sync-app/installations/new?state=signed".to_string())
    }

    async fn complete_installation_setup(
        &self,
        state: &str,
        code: Option<&str>,
        installation_id: Option<u64>,
        setup_action: &str,
    ) -> Result<(), GithubError> {
        self.complete_calls.lock().unwrap().push(CompleteCall {
            state: state.to_string(),
            code: code.map(str::to_string),
            installation_id,
            setup_action: setup_action.to_string(),
        });

        if matches!(state, "" | "malformed" | "ownership-failure")
            || !matches!(setup_action, "install" | "update" | "request")
            || (setup_action != "request" && (code.is_none() || installation_id.is_none()))
        {
            return Err(GithubError::InvalidInstallationState);
        }

        Ok(())
    }

    fn get_github_sync_app_url(&self) -> &str {
        "https://github.com/apps/my-sync-app/installations/new"
    }

    async fn generate_installation_access_token(
        &self,
        _installation_id: u64,
    ) -> Result<GithubInstallationAccessToken, GithubError> {
        unimplemented!()
    }
}

fn mock_router() -> (Router, Arc<MockGithubSyncService>) {
    mock_router_with_team(None)
}

fn mock_router_with_team(team_id: Option<Uuid>) -> (Router, Arc<MockGithubSyncService>) {
    let service = Arc::new(MockGithubSyncService::new());
    let router = github_sync_router(GithubSyncRouterState {
        service: service.clone(),
        entity_access_service: Arc::new(TestEntityAccessService { team_id }),
        authorization_state: RoxAuthorizationState::new(Arc::new(TestAuthorizationService)),
    });
    (router, service)
}

fn request(uri: &str) -> Request<axum::body::Body> {
    Request::builder()
        .uri(uri)
        .body(axum::body::Body::empty())
        .unwrap()
}

fn authenticated_request(uri: &str) -> Request<axum::body::Body> {
    Request::builder()
        .uri(uri)
        .header("authorization", "Bearer valid")
        .body(axum::body::Body::empty())
        .unwrap()
}

fn callback_state(team_id: Option<Uuid>) -> String {
    let state = InstallationState {
        rox_user_id: RoxUserIdStr::try_from(USER_ID.to_string()).unwrap(),
        team_id,
        exp: i64::MAX,
    };
    let payload = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&state).unwrap());
    format!("{payload}.test-signature")
}

fn app_url() -> String {
    AppServiceUrl::unwrap_new().as_str().to_string()
}

#[tokio::test]
async fn install_sync_rejects_unauthenticated_requests() {
    let (router, service) = mock_router();

    let response = router.oneshot(request("/install-sync")).await.unwrap();

    assert_eq!(response.status(), axum::http::StatusCode::UNAUTHORIZED);
    assert!(service.begin_calls().is_empty());
}

#[tokio::test]
async fn install_sync_uses_the_authenticated_users_optional_team() {
    let team_id = Uuid::new_v4();
    let (personal_router, personal_service) = mock_router();
    let (team_router, team_service) = mock_router_with_team(Some(team_id));

    let personal_response = personal_router
        .oneshot(authenticated_request("/install-sync"))
        .await
        .unwrap();
    let team_response = team_router
        .oneshot(authenticated_request("/install-sync"))
        .await
        .unwrap();

    assert_eq!(
        personal_response.status(),
        axum::http::StatusCode::TEMPORARY_REDIRECT
    );
    assert_eq!(
        team_response.status(),
        axum::http::StatusCode::TEMPORARY_REDIRECT
    );
    assert_eq!(
        personal_service.begin_calls(),
        vec![BeginCall {
            rox_user_id: USER_ID.to_string(),
            team_id: None,
        }]
    );
    assert_eq!(
        team_service.begin_calls(),
        vec![BeginCall {
            rox_user_id: USER_ID.to_string(),
            team_id: Some(team_id),
        }]
    );
}

#[tokio::test]
async fn install_sync_does_not_accept_team_context_from_the_query() {
    let (router, service) = mock_router();

    let response = router
        .oneshot(authenticated_request(
            "/install-sync?team_id=00000000-0000-0000-0000-000000000001",
        ))
        .await
        .unwrap();

    assert_eq!(
        response.status(),
        axum::http::StatusCode::TEMPORARY_REDIRECT
    );
    assert_eq!(service.begin_calls()[0].team_id, None);
}

#[tokio::test]
async fn successful_callbacks_redirect_to_the_matching_destination() {
    let (router, _) = mock_router();
    let personal_state = callback_state(None);
    let team_state = callback_state(Some(Uuid::new_v4()));

    let personal = router
        .clone()
        .oneshot(request(&format!(
            "/sync-redirect?state={personal_state}&code=code&installation_id=1&setup_action=install"
        )))
        .await
        .unwrap();
    let team = router
        .oneshot(request(&format!(
            "/sync-redirect?state={team_state}&code=code&installation_id=2&setup_action=update"
        )))
        .await
        .unwrap();

    assert_eq!(
        personal
            .headers()
            .get("location")
            .unwrap()
            .to_str()
            .unwrap(),
        app_url()
    );
    assert_eq!(
        team.headers().get("location").unwrap().to_str().unwrap(),
        format!(
            "{}/app/settings/connections",
            app_url().trim_end_matches('/')
        )
    );
}

#[tokio::test]
async fn request_callback_without_installation_id_redirects_to_the_app() {
    let (router, service) = mock_router();
    let state = callback_state(Some(Uuid::new_v4()));

    let response = router
        .oneshot(request(&format!(
            "/sync-redirect?state={state}&setup_action=request"
        )))
        .await
        .unwrap();

    assert_eq!(
        response.status(),
        axum::http::StatusCode::TEMPORARY_REDIRECT
    );
    assert_eq!(
        response
            .headers()
            .get("location")
            .unwrap()
            .to_str()
            .unwrap(),
        app_url()
    );
    assert_eq!(service.complete_calls()[0].installation_id, None);
}

#[tokio::test]
async fn degraded_callbacks_always_return_a_temporary_redirect() {
    let (router, _) = mock_router();
    let state = callback_state(None);
    let cases = [
        "/sync-redirect".to_string(),
        "/sync-redirect?state=malformed&setup_action=install".to_string(),
        format!(
            "/sync-redirect?state={state}&code=code&installation_id=invalid&setup_action=install"
        ),
        "/sync-redirect?state=ownership-failure&code=code&installation_id=3&setup_action=install"
            .to_string(),
        format!("/sync-redirect?state={state}&setup_action=unknown"),
    ];

    for uri in cases {
        let response = router.clone().oneshot(request(&uri)).await.unwrap();
        assert_eq!(
            response.status(),
            axum::http::StatusCode::TEMPORARY_REDIRECT,
            "callback {uri} did not degrade to a redirect"
        );
        assert_eq!(
            response
                .headers()
                .get("location")
                .unwrap()
                .to_str()
                .unwrap(),
            app_url()
        );
    }
}

#[tokio::test]
async fn wrong_path_returns_not_found() {
    let (router, _) = mock_router();

    let response = router.oneshot(request("/wrong-path")).await.unwrap();

    assert_eq!(response.status(), axum::http::StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn webhook_rejects_an_oversized_declared_body_before_validation() {
    let (router, service) = mock_router();
    let response = router
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/webhook")
                .header(CONTENT_LENGTH, (MAX_GITHUB_WEBHOOK_BODY_BYTES + 1).to_string())
                .header("X-Hub-Signature-256", "sha256=untrusted")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(
        response.status(),
        axum::http::StatusCode::PAYLOAD_TOO_LARGE
    );
    assert!(service.webhook_validation_calls().is_empty());
}

#[tokio::test]
async fn webhook_rejects_an_oversized_body_without_content_length() {
    let (router, service) = mock_router();
    let response = router
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/webhook")
                .header("X-Hub-Signature-256", "sha256=untrusted")
                .body(Body::from(vec![
                    b'x';
                    MAX_GITHUB_WEBHOOK_BODY_BYTES + 1
                ]))
                .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(
        response.status(),
        axum::http::StatusCode::PAYLOAD_TOO_LARGE
    );
    assert!(service.webhook_validation_calls().is_empty());
}

#[tokio::test]
async fn webhook_forwards_a_bounded_body_for_validation() {
    let (router, service) = mock_router();
    let body = br#"{"installation":{"id":1}}"#;
    let response = router
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/webhook")
                .header("X-GitHub-Event", "installation")
                .header("X-GitHub-Delivery", "delivery-id")
                .header("X-Hub-Signature-256", "sha256=valid-signature")
                .body(Body::from(body.as_slice()))
                .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(response.status(), axum::http::StatusCode::OK);
    assert_eq!(
        service.webhook_validation_calls(),
        vec![WebhookValidationCall {
            event_type: "installation".to_owned(),
            signature: "valid-signature".to_owned(),
            body: body.to_vec(),
        }]
    );
}

#[tokio::test]
async fn webhook_work_finishes_after_the_sender_hangs_up() {
    let service = Arc::new(MockGithubSyncService::new_with_blocked_webhook(true));
    let state = GithubSyncRouterState {
        service: service.clone(),
        entity_access_service: Arc::new(TestEntityAccessService { team_id: None }),
        authorization_state: RoxAuthorizationState::new(Arc::new(TestAuthorizationService)),
    };
    let event = ValidatedGithubWebhookEvent::new("installation".to_string(), serde_json::json!({}));
    let mut handler = Box::pin(github_webhook_event_handler(
        axum::extract::State(state),
        GithubWebhookEventExtractor(event),
    ));

    tokio::select! {
        _ = &mut handler => panic!("the work was not released yet"),
        () = service.webhook_started.notified() => {}
    }
    drop(handler);
    service.webhook_released.notify_one();

    tokio::time::timeout(
        std::time::Duration::from_secs(5),
        service.webhook_finished.notified(),
    )
    .await
    .expect("the work stopped with the request");
}
