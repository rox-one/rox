//! Opening the sessions extensions start.

use agent_session_core::model::PrompterKind;
use ai_billing_core::{AiAdmissionError, DenyReason};

use super::task::OwnerOnlyTasks;
use super::*;
use crate::axum_router::extension_sessions::{ExtensionSessionsState, extension_sessions_router};

const TASK: &str = "0197d5c4-0000-7000-8000-000000000001";

struct Route {
    router: Router,
    opener: Arc<RecordingOpener>,
    tasks: Arc<OwnerOnlyTasks>,
}

fn route(opener: RecordingOpener, bots: OneBotDirectory) -> Route {
    let auth = RoxAuthorizationServiceImpl::new(
        FakeJwtValidator,
        InternalAuthConfig {
            api_key: "test-internal-key".into(),
            default_user_id: None,
        },
        SelfBotAuthorizer,
        NoUserApiKeyAuthorizer,
    );
    let opener = Arc::new(opener);
    let tasks = Arc::new(OwnerOnlyTasks::default());
    let create = CreateSessionState::new(
        opener.clone(),
        Arc::new(bots),
        Arc::new(RecordingRequester::default()),
        Arc::new(RecordingControls::default()),
        RoxAuthorizationState::new(Arc::new(auth)),
        NonUserOwners::Disabled,
    );
    Route {
        router: extension_sessions_router(ExtensionSessionsState::new(create, tasks.clone())),
        opener,
        tasks,
    }
}

fn command() -> serde_json::Value {
    serde_json::json!({
        "session_id": AgentSessionId::TEST_A.as_uuid(),
        "user_id": OWNER,
        "agent_id": BotId::TEST_A.as_uuid(),
        "prompt": "Do the task",
        "task_id": TASK,
    })
}

async fn ask(route: &Route, key: Option<&str>, command: String) -> (StatusCode, String) {
    let mut request = Request::post("/internal/extension-sessions")
        .header(header::CONTENT_TYPE, "application/json");
    if let Some(key) = key {
        request = request.header(rox_authorization_inbound::INTERNAL_API_KEY_HEADER, key);
    }
    let response = route
        .router
        .clone()
        .oneshot(request.body(Body::from(command)).unwrap())
        .await
        .unwrap();
    let status = response.status();
    let body = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    (status, String::from_utf8(body.to_vec()).unwrap())
}

#[tokio::test]
async fn a_started_session_runs_the_persons_agent_on_the_packages_prompt() {
    let route = route(RecordingOpener::default(), OneBotDirectory::managed_agent());
    let (status, _) = ask(&route, Some("test-internal-key"), command().to_string()).await;
    assert_eq!(status, StatusCode::CREATED);

    let opened = route.opener.managed.lock().unwrap();
    let [request] = opened.as_slice() else {
        panic!("one session is opened: {}", opened.len());
    };
    assert_eq!(request.id, Some(AgentSessionId::TEST_A));
    assert_eq!(
        request.owner,
        Owner::User(RoxUserIdStr::try_from(OWNER.to_owned()).unwrap())
    );
    // The agent's own profile, so its model, instructions and tools apply.
    assert_eq!(
        request.profile.as_ref().map(|selected| selected.bot_id),
        Some(BotId::TEST_A)
    );
    let prompt = request.prompt.as_ref().expect("the agent is prompted");
    assert_eq!(prompt.prompt, "Do the task");
    // The package wrote it, so it is never taken for the person's own words.
    assert_eq!(prompt.prompter, PrompterKind::Program);
    assert_eq!(
        *route.tasks.calls.lock().unwrap(),
        [(AgentSessionId::TEST_A, OWNER.to_owned(), TASK.to_owned())]
    );
}

#[tokio::test]
async fn a_task_that_cannot_be_linked_does_not_undo_the_start() {
    let route = route(RecordingOpener::default(), OneBotDirectory::managed_agent());
    let mut command = command();
    command["task_id"] = "0197d5c4-0000-7000-8000-000000000404".into();
    let (status, _) = ask(&route, Some("test-internal-key"), command.to_string()).await;
    assert_eq!(status, StatusCode::CREATED);
}

#[tokio::test]
async fn only_our_services_start_sessions_for_people() {
    let route = route(RecordingOpener::default(), OneBotDirectory::managed_agent());
    for key in [None, Some("wrong")] {
        let (status, _) = ask(&route, key, command().to_string()).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
    }
    assert!(route.opener.managed.lock().unwrap().is_empty());
}

#[tokio::test]
async fn a_refusal_names_its_reason() {
    let mut stranger = command();
    stranger["user_id"] = "macro|stranger@example.com".into();
    let mut unknown = command();
    unknown["agent_id"] = BotId::TEST_B.as_uuid().to_string().into();
    let refusing = |refusal| RecordingOpener {
        refusal: Some(refusal),
        ..RecordingOpener::default()
    };
    for (opener, command, status, code) in [
        (
            RecordingOpener::default(),
            stranger.to_string(),
            StatusCode::NOT_FOUND,
            "agent_unavailable",
        ),
        (
            RecordingOpener::default(),
            unknown.to_string(),
            StatusCode::NOT_FOUND,
            "agent_unavailable",
        ),
        (
            refusing(AiAdmissionError::Denied(DenyReason::AllowanceExhausted)),
            command().to_string(),
            StatusCode::PAYMENT_REQUIRED,
            "allowance_exhausted",
        ),
        (
            refusing(AiAdmissionError::Unavailable),
            command().to_string(),
            StatusCode::CONFLICT,
            "runtime_unavailable",
        ),
        (
            RecordingOpener::default(),
            "{}".to_owned(),
            StatusCode::BAD_REQUEST,
            "invalid_command",
        ),
    ] {
        let route = route(opener, OneBotDirectory::managed_agent());
        let answer = ask(&route, Some("test-internal-key"), command).await;
        assert_eq!(answer, (status, format!(r#"{{"code":"{code}"}}"#)));
        assert!(route.opener.managed.lock().unwrap().is_empty());
    }
}
