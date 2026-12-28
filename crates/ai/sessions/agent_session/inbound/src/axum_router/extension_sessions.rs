//! Opens the sessions extensions start, for the service that runs their calls.

use std::{sync::Arc, time::Duration};

use agent_session_core::{
    control::ControlPrincipal,
    error::AgentSessionError,
    extension_sessions::{
        EarlierStart, EarlierStarts, ExtensionSessionError, FirstPromptPlace, OpenExtensionSession,
    },
    model::AgentSessionId,
    ports::{
        AgentSessionNotificationRecipient, BotDirectory, ControlEvent, ExternalSessionRequester,
        FirstPrompt, SelectedPersona, SessionOpener, persona_for_owner,
    },
    session_task::SessionTasks,
};
use ai_billing_core::AiAdmissionError;
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, FromRef, State, rejection::JsonRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::post,
};
use bot_id::BotId;
use model_owner::Owner;
use rox_authorization_core::ports::RoxAuthorizationService;
use rox_authorization_inbound::{
    InternalOnly, RoxAuthorizationExtractor, RoxAuthorizationState, require_internal,
};
use tracing::Instrument as _;

use super::{CreateSessionApiError, CreateSessionState, PersonaSessionRequest};

/// Shorter than the caller's own limit, so the caller reads this answer. The start itself goes on:
/// an agent on a person's own computer may take longer to pick it up.
const OPEN_TIMEOUT: Duration = Duration::from_secs(110);
const MAX_COMMAND_BYTES: usize = 64 * 1024;

/// State of the route: what creates a person's own session, and the task links.
pub struct ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth> {
    create: CreateSessionState<Opener, Bots, Requests, Controls, Auth>,
    tasks: Arc<dyn SessionTasks>,
    earlier: Arc<dyn EarlierStarts>,
}

impl<Opener, Bots, Requests, Controls, Auth>
    ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>
{
    /// Create route state.
    pub fn new(
        create: CreateSessionState<Opener, Bots, Requests, Controls, Auth>,
        tasks: Arc<dyn SessionTasks>,
        earlier: Arc<dyn EarlierStarts>,
    ) -> Self {
        Self {
            create,
            tasks,
            earlier,
        }
    }
}

// Manual Clone impl so the ports don't need to be Clone (all behind Arcs).
impl<Opener, Bots, Requests, Controls, Auth> Clone
    for ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>
{
    fn clone(&self) -> Self {
        Self {
            create: self.create.clone(),
            tasks: Arc::clone(&self.tasks),
            earlier: Arc::clone(&self.earlier),
        }
    }
}

impl<Opener, Bots, Requests, Controls, Auth>
    FromRef<ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>>
    for RoxAuthorizationState<Auth>
{
    fn from_ref(state: &ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>) -> Self {
        state.create.authorization_state.clone()
    }
}

/// Build the router serving `POST /internal/extension-sessions`. Only our services may call it.
pub fn extension_sessions_router<Opener, Bots, Requests, Controls, Auth>(
    state: ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>,
) -> Router
where
    Opener: SessionOpener,
    Bots: BotDirectory,
    Requests: ExternalSessionRequester,
    Controls: AgentSessionNotificationRecipient,
    Auth: RoxAuthorizationService,
{
    let authorization = state.create.authorization_state.clone();
    Router::new()
        .route(
            "/internal/extension-sessions",
            post(open_handler::<Opener, Bots, Requests, Controls, Auth>)
                .layer(require_internal(authorization)),
        )
        .layer(DefaultBodyLimit::max(MAX_COMMAND_BYTES))
        .with_state(state)
}

/// A failure the calling service maps to what the extension sees.
struct ApiError(ExtensionSessionError);

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let status = match self.0 {
            ExtensionSessionError::InvalidCommand => StatusCode::BAD_REQUEST,
            ExtensionSessionError::AgentUnavailable => StatusCode::NOT_FOUND,
            ExtensionSessionError::AllowanceExhausted => StatusCode::PAYMENT_REQUIRED,
            ExtensionSessionError::RuntimeUnavailable | ExtensionSessionError::IdTaken => {
                StatusCode::CONFLICT
            }
            ExtensionSessionError::OutcomeUnknown => StatusCode::BAD_GATEWAY,
        };
        (status, Json(self.0)).into_response()
    }
}

pub(super) fn refusal(error: CreateSessionApiError) -> ExtensionSessionError {
    match error {
        CreateSessionApiError::UnknownBot
        | CreateSessionApiError::NotAnAgentBot
        | CreateSessionApiError::NotYourBot
        | CreateSessionApiError::UnmanagedSystemBot
        | CreateSessionApiError::Domain(
            AgentSessionError::NoRuntimeAccess(_)
            | AgentSessionError::TeamAgentComputer
            | AgentSessionError::Forbidden
            | AgentSessionError::Enterprise(_),
        ) => ExtensionSessionError::AgentUnavailable,
        CreateSessionApiError::Domain(
            AgentSessionError::RuntimeUnavailable(_)
            | AgentSessionError::Disconnected(_)
            | AgentSessionError::Admission(AiAdmissionError::Unavailable),
        ) => ExtensionSessionError::RuntimeUnavailable,
        CreateSessionApiError::Domain(AgentSessionError::Admission(_)) => {
            ExtensionSessionError::AllowanceExhausted
        }
        CreateSessionApiError::Domain(AgentSessionError::SessionIdTaken(_)) => {
            ExtensionSessionError::IdTaken
        }
        error => {
            tracing::error!(error = ?error, "an extension's session failed to open");
            ExtensionSessionError::OutcomeUnknown
        }
    }
}

async fn open_handler<Opener, Bots, Requests, Controls, Auth>(
    State(state): State<ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>>,
    _internal: RoxAuthorizationExtractor<Auth, InternalOnly>,
    command: Result<Json<OpenExtensionSession>, JsonRejection>,
) -> Result<StatusCode, ApiError>
where
    Opener: SessionOpener,
    Bots: BotDirectory,
    Requests: ExternalSessionRequester,
    Controls: AgentSessionNotificationRecipient,
    Auth: RoxAuthorizationService,
{
    let Json(command) = command.map_err(|_| ApiError(ExtensionSessionError::InvalidCommand))?;
    let span = tracing::info_span!(
        "extension_session.open",
        agent_session.id = %command.session_id,
        bot.id = %command.agent_id,
        has_task = command.task_id.is_some(),
        outcome = tracing::field::Empty,
    );
    // The span is the work's, so it tells how a start ended even after the answer.
    let work = async move {
        let opened = open(state, command).await;
        let span = tracing::Span::current();
        match opened {
            Ok(()) => span.record("outcome", "opened"),
            Err(error) => span.record("outcome", tracing::field::debug(error)),
        };
        opened
    };
    match tokio::time::timeout(OPEN_TIMEOUT, tokio::spawn(work.instrument(span))).await {
        Ok(Ok(Ok(()))) => Ok(StatusCode::CREATED),
        Ok(Ok(Err(error))) => Err(ApiError(error)),
        Ok(Err(_)) | Err(_) => Err(ApiError(ExtensionSessionError::OutcomeUnknown)),
    }
}

async fn open<Opener, Bots, Requests, Controls, Auth>(
    state: ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>,
    command: OpenExtensionSession,
) -> Result<(), ExtensionSessionError>
where
    Opener: SessionOpener,
    Bots: BotDirectory,
    Requests: ExternalSessionRequester,
    Controls: AgentSessionNotificationRecipient,
    Auth: RoxAuthorizationService,
{
    let earlier = earlier_start(&state, &command).await?;
    let has_task = earlier.as_ref().is_some_and(|earlier| earlier.has_task);
    match earlier {
        None => {
            let opened = open_new(&state, &command).await;
            settle(&state, &command, opened).await?;
        }
        Some(_) if command.prompt.is_none() => {}
        Some(earlier) => repeat(&state, &command, earlier.prompt).await?,
    }
    if let Some(task) = command.task_id.as_deref().filter(|_| !has_task) {
        let id = AgentSessionId::new_from_uuid(command.session_id);
        // The agent is already at work, so a failed link must not report the start as failed.
        if let Err(error) = state.tasks.link_task(id, &command.user_id, task).await {
            tracing::warn!(error = ?error, "an extension's session was not linked to its task");
        }
    }
    Ok(())
}

/// What an earlier copy of this start left, refusing a session that is not this start's.
async fn earlier_start<Opener, Bots, Requests, Controls, Auth>(
    state: &ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>,
    command: &OpenExtensionSession,
) -> Result<Option<EarlierStart>, ExtensionSessionError> {
    let id = AgentSessionId::new_from_uuid(command.session_id);
    let found = state
        .earlier
        .find(id, command.prompt_id())
        .await
        .map_err(|error| refusal(error.into()))?;
    match found {
        Some(earlier)
            if earlier.owner != Owner::User(command.user_id.clone())
                || earlier.agent != BotId::new_from_uuid(command.agent_id) =>
        {
            Err(ExtensionSessionError::IdTaken)
        }
        found => Ok(found),
    }
}

/// Bring a start whose session is there to its end, without ever sending the prompt twice.
async fn repeat<Opener, Bots, Requests, Controls, Auth>(
    state: &ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>,
    command: &OpenExtensionSession,
    prompt: FirstPromptPlace,
) -> Result<(), ExtensionSessionError>
where
    Bots: BotDirectory,
    Controls: AgentSessionNotificationRecipient,
{
    let hand_over_again = match prompt {
        FirstPromptPlace::Sent => return Ok(()),
        FirstPromptPlace::Unsure => false,
        // Only one copy can take the prompt out of the queue, and that copy sends it.
        FirstPromptPlace::Waiting => withdraw(state, command).await,
        // A sandbox may still be starting under the first copy, which brings the prompt itself.
        FirstPromptPlace::Nowhere => runs_on_a_computer(state, command).await,
    };
    if !hand_over_again {
        return only_if_sent(state, command).await;
    }
    let handed = hand_over(state, command).await;
    settle(state, command, handed).await
}

/// Take the waiting prompt back out of the session's queue. `false` when it is no longer there.
async fn withdraw<Opener, Bots, Requests, Controls, Auth>(
    state: &ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>,
    command: &OpenExtensionSession,
) -> bool
where
    Controls: AgentSessionNotificationRecipient,
{
    let session_id = AgentSessionId::new_from_uuid(command.session_id);
    state
        .create
        .controls
        .remove_queued_control(
            session_id,
            command.prompt_id(),
            Some(command.user_id.clone()),
        )
        .await
        .inspect_err(|error| {
            tracing::info!(%session_id, reason = %error, "a waiting first prompt was not taken back");
        })
        .is_ok()
}

/// Whether the agent runs on a person's computer, whose session is made without the prompt.
async fn runs_on_a_computer<Opener, Bots, Requests, Controls, Auth>(
    state: &ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>,
    command: &OpenExtensionSession,
) -> bool
where
    Bots: BotDirectory,
{
    let persona = persona_for_owner(
        state.create.bots.as_ref(),
        BotId::new_from_uuid(command.agent_id),
        &Owner::User(command.user_id.clone()),
    )
    .await;
    matches!(persona, Ok(SelectedPersona::External { .. }))
}

/// Another copy of the start has the prompt: it is started only once the prompt went out.
async fn only_if_sent<Opener, Bots, Requests, Controls, Auth>(
    state: &ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>,
    command: &OpenExtensionSession,
) -> Result<(), ExtensionSessionError> {
    match earlier_start(state, command).await? {
        Some(left) if left.prompt == FirstPromptPlace::Sent || command.prompt.is_none() => Ok(()),
        _ => Err(ExtensionSessionError::OutcomeUnknown),
    }
}

/// Answer for an open or a hand-over. The session accepts a prompt it only queues, so an accepted
/// one is looked up before the start is called started.
async fn settle<Opener, Bots, Requests, Controls, Auth>(
    state: &ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>,
    command: &OpenExtensionSession,
    outcome: Result<(), CreateSessionApiError>,
) -> Result<(), ExtensionSessionError>
where
    Bots: BotDirectory,
    Controls: AgentSessionNotificationRecipient,
{
    match outcome {
        Ok(()) if command.prompt.is_none() => Ok(()),
        Ok(()) => match earlier_start(state, command).await?.map(|left| left.prompt) {
            Some(FirstPromptPlace::Waiting | FirstPromptPlace::Unsure) => {
                Err(ExtensionSessionError::OutcomeUnknown)
            }
            // The session took it, and the history may be a moment behind.
            _ => Ok(()),
        },
        // The same start sent twice at once: the other copy is opening the session.
        Err(CreateSessionApiError::Domain(AgentSessionError::SessionIdTaken(_))) => {
            only_if_sent(state, command).await
        }
        Err(error) => {
            // Reported as failed, so the prompt must not go out later when the computer connects.
            if matches!(
                &error,
                CreateSessionApiError::Domain(AgentSessionError::Disconnected(_))
            ) && runs_on_a_computer(state, command).await
            {
                withdraw(state, command).await;
            }
            Err(refusal(error))
        }
    }
}

/// Hand over the prompt of a start whose session is there and whose prompt did not go out.
async fn hand_over<Opener, Bots, Requests, Controls, Auth>(
    state: &ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>,
    command: &OpenExtensionSession,
) -> Result<(), CreateSessionApiError>
where
    Controls: AgentSessionNotificationRecipient,
{
    let Some(prompt) = first_prompt(command) else {
        return Ok(());
    };
    let (client, prompter) = (prompt.client, prompt.prompter);
    let (action_id, action) = prompt.into_action();
    state
        .create
        .controls
        .control_event(
            AgentSessionId::new_from_uuid(command.session_id),
            ControlEvent {
                action,
                action_id: Some(action_id),
                actor: Some(command.user_id.clone()),
                context: None,
                client,
                prompter,
            },
        )
        .await
        .map(drop)
        .map_err(CreateSessionApiError::from)
}

/// A package wrote the prompt, so it never counts as the person's own words.
fn first_prompt(command: &OpenExtensionSession) -> Option<FirstPrompt> {
    command.prompt.clone().map(|prompt| FirstPrompt {
        action_id: Some(command.prompt_id()),
        prompter: ControlPrincipal::Program.prompter(),
        ..FirstPrompt::text(prompt)
    })
}

async fn open_new<Opener, Bots, Requests, Controls, Auth>(
    state: &ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>,
    command: &OpenExtensionSession,
) -> Result<(), CreateSessionApiError>
where
    Opener: SessionOpener,
    Bots: BotDirectory,
    Requests: ExternalSessionRequester,
    Controls: AgentSessionNotificationRecipient,
    Auth: RoxAuthorizationService,
{
    let user = &command.user_id;
    super::open_persona_session(
        &state.create,
        PersonaSessionRequest {
            id: Some(AgentSessionId::new_from_uuid(command.session_id)),
            bot_id: Some(BotId::new_from_uuid(command.agent_id)),
            owner: Owner::User(user.clone()),
            origin: trigger_context::TriggerOrigin::Requested { by: user.clone() },
            repo_url: None,
            repo_branch: None,
            instructions: None,
            model: None,
            first_prompt: first_prompt(command),
        },
    )
    .await
    .map(drop)
}
