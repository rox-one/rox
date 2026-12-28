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
    let started = match earlier {
        None => open_new(&state, &command).await,
        Some(earlier) if earlier.prompt == FirstPromptPlace::Sent || command.prompt.is_none() => {
            Ok(())
        }
        // The same id again, so the session drops a copy it already holds.
        Some(_) if waits_for_computer(&state, &command).await => hand_over(&state, &command).await,
        // The first copy may still be starting the sandbox and bring the prompt itself. One that
        // failed left a session nothing sends the prompt to, so it is never reported as started.
        Some(_) => return Err(ExtensionSessionError::OutcomeUnknown),
    };
    if let Err(error) = started {
        settle(&state, &command, error).await?;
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

/// Whether the agent runs on a person's computer. A prompt it could not get waits in the session
/// and goes out when the computer connects; nothing sends a sandbox's prompt again by itself.
async fn waits_for_computer<Opener, Bots, Requests, Controls, Auth>(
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

/// Decide what a failed open or hand-over left. Work that waits for the person's computer is
/// started: reporting a failure would make the package start it a second time.
async fn settle<Opener, Bots, Requests, Controls, Auth>(
    state: &ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>,
    command: &OpenExtensionSession,
    error: CreateSessionApiError,
) -> Result<(), ExtensionSessionError>
where
    Bots: BotDirectory,
{
    // The other copy of a start sent twice at once is opening the session.
    let raced = matches!(
        &error,
        CreateSessionApiError::Domain(AgentSessionError::SessionIdTaken(_))
    );
    let offline = matches!(
        &error,
        CreateSessionApiError::Domain(AgentSessionError::Disconnected(_))
    );
    if !raced && !offline {
        return Err(refusal(error));
    }
    let left = earlier_start(state, command).await?;
    let started = match left.map(|left| left.prompt) {
        Some(FirstPromptPlace::Sent) => true,
        Some(FirstPromptPlace::Waiting) => waits_for_computer(state, command).await,
        Some(FirstPromptPlace::Nowhere) => command.prompt.is_none(),
        None => false,
    };
    match started {
        true => Ok(()),
        // Only the other copy's own answer can tell.
        false if raced => Err(ExtensionSessionError::OutcomeUnknown),
        false => Err(refusal(error)),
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
