//! Opens the sessions extensions start, for the service that runs their calls.

use std::{sync::Arc, time::Duration};

use agent_session_core::{
    control::ControlPrincipal,
    error::AgentSessionError,
    extension_sessions::{
        EarlierStart, EarlierStarts, ExtensionSessionError, OpenExtensionSession,
    },
    model::AgentSessionId,
    ports::{
        AgentSessionNotificationRecipient, BotDirectory, ControlEvent, ExternalSessionRequester,
        FirstPrompt, SessionOpener,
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
    async {
        let work = tokio::spawn(open(state, command).in_current_span());
        let opened = match tokio::time::timeout(OPEN_TIMEOUT, work).await {
            Ok(Ok(opened)) => opened,
            Ok(Err(_)) | Err(_) => Err(ExtensionSessionError::OutcomeUnknown),
        };
        let span = tracing::Span::current();
        match opened {
            Ok(()) => {
                span.record("outcome", "opened");
                Ok(StatusCode::CREATED)
            }
            Err(error) => {
                span.record("outcome", tracing::field::debug(error));
                Err(ApiError(error))
            }
        }
    }
    .instrument(span)
    .await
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
    let has_task = match earlier_start(&state, &command).await? {
        Some(earlier) => {
            if !earlier.prompted {
                prompt_again(&state, &command).await?;
            }
            earlier.has_task
        }
        None => {
            open_new(&state, &command).await?;
            false
        }
    };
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

/// Hand over the prompt of a start whose session was made but never got it.
async fn prompt_again<Opener, Bots, Requests, Controls, Auth>(
    state: &ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>,
    command: &OpenExtensionSession,
) -> Result<(), ExtensionSessionError>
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
        .map_err(|error| refusal(error.into()))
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
) -> Result<(), ExtensionSessionError>
where
    Opener: SessionOpener,
    Bots: BotDirectory,
    Requests: ExternalSessionRequester,
    Controls: AgentSessionNotificationRecipient,
    Auth: RoxAuthorizationService,
{
    let user = &command.user_id;
    let opened = super::open_persona_session(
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
    .map_err(refusal);
    match opened {
        Ok(_) => Ok(()),
        // The same start sent twice at once: the other copy is opening the session. Its prompt
        // may not have arrived yet, and only its own answer or a repeat can tell.
        Err(ExtensionSessionError::IdTaken) => match earlier_start(state, command).await? {
            Some(earlier) if earlier.prompted || command.prompt.is_none() => Ok(()),
            _ => Err(ExtensionSessionError::OutcomeUnknown),
        },
        Err(error) => Err(error),
    }
}
