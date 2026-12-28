//! Opening the sessions extensions start.

use std::time::Duration;

use agent_session_core::{
    extension_sessions::{
        EarlierStart, EarlierStarts, ExtensionSessionError, FirstPromptPlace, OpenExtensionSession,
    },
    model::PrompterKind,
};
use ai_billing_core::{AiAdmissionError, DenyReason};

use super::task::OwnerOnlyTasks;
use super::*;
use crate::axum_router::extension_sessions::{
    ExtensionSessionsState, extension_sessions_router, refusal,
};

const TASK: &str = "0197d5c4-0000-7000-8000-000000000001";

/// What each look at the session finds, the last one again and again, answered after `delay`.
#[derive(Default)]
struct Earlier {
    finds: Vec<Option<EarlierStart>>,
    looks: std::sync::atomic::AtomicUsize,
    delay: Duration,
}

impl EarlierStarts for Earlier {
    fn find(
        &self,
        _: AgentSessionId,
        _: AgentActionId,
    ) -> std::pin::Pin<
        Box<
            dyn Future<Output = agent_session_core::error::Result<Option<EarlierStart>>>
                + Send
                + '_,
        >,
    > {
        Box::pin(async {
            tokio::time::sleep(self.delay).await;
            let look = self.looks.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            Ok(self.finds[look.min(self.finds.len() - 1)].clone())
        })
    }
}

fn left(prompt: FirstPromptPlace) -> EarlierStart {
    EarlierStart {
        owner: Owner::User(RoxUserIdStr::try_from(OWNER.to_owned()).unwrap()),
        agent: BotId::TEST_A,
        prompt,
        has_task: false,
    }
}

fn earlier(prompt: FirstPromptPlace) -> Earlier {
    finds(&[Some(prompt)])
}

/// `None` is a look that finds no session.
fn finds(places: &[Option<FirstPromptPlace>]) -> Earlier {
    Earlier {
        finds: places.iter().map(|place| place.map(left)).collect(),
        ..Earlier::default()
    }
}

/// A first start whose prompt goes out.
fn first_start() -> Earlier {
    finds(&[None, Some(FirstPromptPlace::Sent)])
}

struct Route {
    router: Router,
    opener: Arc<RecordingOpener>,
    controls: Arc<RecordingControls>,
    tasks: Arc<OwnerOnlyTasks>,
}

fn route(opener: RecordingOpener, bots: OneBotDirectory) -> Route {
    route_after(first_start(), opener, bots)
}

fn route_after(earlier: Earlier, opener: RecordingOpener, bots: OneBotDirectory) -> Route {
    route_with(earlier, opener, bots, RecordingControls::default())
}

fn route_with(
    earlier: Earlier,
    opener: RecordingOpener,
    bots: OneBotDirectory,
    controls: RecordingControls,
) -> Route {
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
    let controls = Arc::new(controls);
    let tasks = Arc::new(OwnerOnlyTasks::default());
    let create = CreateSessionState::new(
        opener.clone(),
        Arc::new(bots),
        Arc::new(RecordingRequester::default()),
        controls.clone(),
        RoxAuthorizationState::new(Arc::new(auth)),
        NonUserOwners::Disabled,
    );
    Route {
        router: extension_sessions_router(ExtensionSessionsState::new(
            create,
            tasks.clone(),
            Arc::new(earlier),
        )),
        opener,
        controls,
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
        let route = route_after(finds(&[None]), opener, OneBotDirectory::managed_agent());
        let answer = ask(&route, Some("test-internal-key"), command).await;
        assert_eq!(answer, (status, format!(r#"{{"code":"{code}"}}"#)));
        assert!(route.opener.managed.lock().unwrap().is_empty());
    }
}

fn prompt_id() -> AgentActionId {
    serde_json::from_value::<OpenExtensionSession>(command())
        .unwrap()
        .prompt_id()
}

#[tokio::test]
async fn a_repeat_hands_over_a_prompt_that_did_not_go_out() {
    use FirstPromptPlace::{Nowhere, Sent, Waiting};
    let handed_over = [Some(Nowhere), Some(Sent)];
    let taken_first = [Some(Waiting), Some(Nowhere), Some(Sent)];
    for (places, bots, taken_back) in [
        (&handed_over[..], OneBotDirectory::external_agent(), 0),
        (&taken_first[..], OneBotDirectory::external_agent(), 1),
        (&taken_first[..], OneBotDirectory::managed_agent(), 1),
    ] {
        let route = route_after(finds(places), RecordingOpener::default(), bots);
        let (status, _) = ask(&route, Some("test-internal-key"), command().to_string()).await;
        assert_eq!(status, StatusCode::CREATED);
        assert!(route.opener.managed.lock().unwrap().is_empty());
        // A copy left in the queue would be taken for the prompt itself and never sent.
        assert_eq!(route.controls.removed.lock().unwrap().len(), taken_back);

        let events = route.controls.events.lock().unwrap();
        let [(session, event)] = events.as_slice() else {
            panic!("one prompt is sent: {}", events.len());
        };
        assert_eq!(*session, AgentSessionId::TEST_A);
        assert_eq!(event.action_id, Some(prompt_id()));
        assert_eq!(event.prompter, PrompterKind::Program);
        assert_eq!(
            event.actor.as_ref().map(ToString::to_string).as_deref(),
            Some(OWNER)
        );
        // The first copy never reached the task link either.
        assert_eq!(route.tasks.calls.lock().unwrap().len(), 1);
    }
}

#[tokio::test]
async fn a_repeat_leaves_a_prompt_another_copy_may_have_sent() {
    use FirstPromptPlace::{Nowhere, Sent, Unsure, Waiting};
    for (places, dispatched, expected) in [
        // The sandbox may still be starting under the first copy.
        ([Nowhere, Nowhere], false, StatusCode::BAD_GATEWAY),
        ([Unsure, Unsure], false, StatusCode::BAD_GATEWAY),
        // It left the queue between the look and the removal.
        ([Waiting, Nowhere], true, StatusCode::BAD_GATEWAY),
        ([Waiting, Sent], true, StatusCode::CREATED),
        // Another copy sent it and failed half way before this one took it out.
        ([Waiting, Sent], false, StatusCode::CREATED),
    ] {
        let route = route_with(
            finds(&places.map(Some)),
            RecordingOpener::default(),
            OneBotDirectory::managed_agent(),
            RecordingControls {
                dispatched,
                ..RecordingControls::default()
            },
        );
        let (status, _) = ask(&route, Some("test-internal-key"), command().to_string()).await;
        assert_eq!(status, expected);
        assert!(route.controls.events.lock().unwrap().is_empty());
        let linked = usize::from(expected == StatusCode::CREATED);
        assert_eq!(route.tasks.calls.lock().unwrap().len(), linked);
    }
}

#[tokio::test]
async fn a_session_asked_for_without_a_prompt_is_complete_as_it_stands() {
    let route = route_after(
        earlier(FirstPromptPlace::Nowhere),
        RecordingOpener::default(),
        OneBotDirectory::external_agent(),
    );
    let mut idle = command();
    idle.as_object_mut().unwrap().remove("prompt");
    let (status, _) = ask(&route, Some("test-internal-key"), idle.to_string()).await;
    assert_eq!(status, StatusCode::CREATED);
    assert!(route.controls.events.lock().unwrap().is_empty());
}

#[tokio::test]
async fn a_start_is_answered_by_where_its_prompt_is() {
    use FirstPromptPlace::{Nowhere, Sent, Unsure, Waiting};
    for (offline, place, expected) in [
        (false, Sent, StatusCode::CREATED),
        // The session accepts a prompt it only queues.
        (false, Waiting, StatusCode::BAD_GATEWAY),
        // Another copy of the start took it back meanwhile.
        (false, Nowhere, StatusCode::BAD_GATEWAY),
        // Another copy sent it once the computer was back.
        (true, Sent, StatusCode::CREATED),
        // It may still run, so the failure is not final.
        (true, Waiting, StatusCode::BAD_GATEWAY),
        (true, Unsure, StatusCode::BAD_GATEWAY),
        (true, Nowhere, StatusCode::CONFLICT),
    ] {
        let route = route_with(
            finds(&[None, Some(place)]),
            RecordingOpener::default(),
            OneBotDirectory::external_agent(),
            RecordingControls {
                offline,
                ..RecordingControls::default()
            },
        );
        let (status, _) = ask(&route, Some("test-internal-key"), command().to_string()).await;
        assert_eq!(status, expected, "offline: {offline}, prompt: {place:?}");
        let linked = usize::from(expected == StatusCode::CREATED);
        assert_eq!(route.tasks.calls.lock().unwrap().len(), linked);
    }
}

#[tokio::test]
async fn a_repeat_of_a_finished_start_prompts_nobody() {
    let mut done = earlier(FirstPromptPlace::Sent);
    done.finds[0].as_mut().unwrap().has_task = true;
    let route = route_after(
        done,
        RecordingOpener::default(),
        OneBotDirectory::managed_agent(),
    );
    let (status, _) = ask(&route, Some("test-internal-key"), command().to_string()).await;
    assert_eq!(status, StatusCode::CREATED);
    assert!(route.opener.managed.lock().unwrap().is_empty());
    assert!(route.controls.events.lock().unwrap().is_empty());
    assert!(route.tasks.calls.lock().unwrap().is_empty());
}

#[tokio::test]
async fn an_id_of_another_person_or_agent_is_taken() {
    let mut foreign = earlier(FirstPromptPlace::Nowhere);
    foreign.finds[0].as_mut().unwrap().owner =
        Owner::User(RoxUserIdStr::try_from(STRANGER.to_owned()).unwrap());
    let mut other_agent = earlier(FirstPromptPlace::Nowhere);
    other_agent.finds[0].as_mut().unwrap().agent = BotId::TEST_B;
    for start in [foreign, other_agent] {
        let route = route_after(
            start,
            RecordingOpener::default(),
            OneBotDirectory::managed_agent(),
        );
        let answer = ask(&route, Some("test-internal-key"), command().to_string()).await;
        assert_eq!(
            answer,
            (StatusCode::CONFLICT, r#"{"code":"id_taken"}"#.to_owned())
        );
        assert!(route.controls.events.lock().unwrap().is_empty());
    }
}

#[tokio::test]
async fn an_agent_on_a_persons_computer_gets_the_prompt_under_the_same_id() {
    let route = route(
        RecordingOpener::default(),
        OneBotDirectory::external_agent(),
    );
    let (status, _) = ask(&route, Some("test-internal-key"), command().to_string()).await;
    assert_eq!(status, StatusCode::CREATED);
    let events = route.controls.events.lock().unwrap();
    let ids: Vec<_> = events.iter().map(|(_, event)| event.action_id).collect();
    assert_eq!(ids, [Some(prompt_id())]);
}

#[tokio::test(start_paused = true)]
async fn a_slow_start_goes_on_after_the_answer() {
    let slow = Earlier {
        delay: Duration::from_secs(150),
        ..first_start()
    };
    let route = route_after(
        slow,
        RecordingOpener::default(),
        OneBotDirectory::managed_agent(),
    );
    let answer = ask(&route, Some("test-internal-key"), command().to_string()).await;
    assert_eq!(
        answer,
        (
            StatusCode::BAD_GATEWAY,
            r#"{"code":"outcome_unknown"}"#.to_owned()
        )
    );
    assert!(route.opener.managed.lock().unwrap().is_empty());
    tokio::time::sleep(Duration::from_secs(60)).await;
    assert_eq!(route.opener.managed.lock().unwrap().len(), 1);
}

#[test]
fn an_agent_kept_to_other_people_is_not_available() {
    assert_eq!(
        refusal(AgentSessionError::Forbidden.into()),
        ExtensionSessionError::AgentUnavailable
    );
}
