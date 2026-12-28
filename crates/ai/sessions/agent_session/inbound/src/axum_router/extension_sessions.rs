//! Opens the sessions extensions start, for the service that runs their calls.

use std::{sync::Arc, time::Duration};

use agent_session_core::{
    control::ControlPrincipal,
    error::AgentSessionError,
    extension_sessions::{ExtensionSessionError, OpenExtensionSession},
    model::AgentSessionId,
    ports::{
        AgentSessionNotificationRecipient, BotDirectory, ExternalSessionRequester, FirstPrompt,
        SessionOpener,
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

/// Shorter than the caller's own limit, so the caller reads this answer.
const OPEN_TIMEOUT: Duration = Duration::from_secs(110);
const MAX_COMMAND_BYTES: usize = 64 * 1024;

/// State of the route: what creates a person's own session, and the task links.
pub struct ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth> {
    create: CreateSessionState<Opener, Bots, Requests, Controls, Auth>,
    tasks: Arc<dyn SessionTasks>,
}

impl<Opener, Bots, Requests, Controls, Auth>
    ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>
{
    /// Create route state.
    pub fn new(
        create: CreateSessionState<Opener, Bots, Requests, Controls, Auth>,
        tasks: Arc<dyn SessionTasks>,
    ) -> Self {
        Self { create, tasks }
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

fn refusal(error: CreateSessionApiError) -> ExtensionSessionError {
    match error {
        CreateSessionApiError::UnknownBot
        | CreateSessionApiError::NotAnAgentBot
        | CreateSessionApiError::NotYourBot
        | CreateSessionApiError::UnmanagedSystemBot
        | CreateSessionApiError::Domain(
            AgentSessionError::NoRuntimeAccess(_)
            | AgentSessionError::TeamAgentComputer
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
        let opened = tokio::time::timeout(OPEN_TIMEOUT, open(&state, command))
            .await
            .unwrap_or(Err(ExtensionSessionError::OutcomeUnknown));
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
    state: &ExtensionSessionsState<Opener, Bots, Requests, Controls, Auth>,
    command: OpenExtensionSession,
) -> Result<(), ExtensionSessionError>
where
    Opener: SessionOpener,
    Bots: BotDirectory,
    Requests: ExternalSessionRequester,
    Controls: AgentSessionNotificationRecipient,
    Auth: RoxAuthorizationService,
{
    let id = AgentSessionId::new_from_uuid(command.session_id);
    let user = command.user_id;
    // A package wrote the prompt, so it never counts as the person's own words.
    let prompter = ControlPrincipal::Program.prompter();
    let session = super::open_persona_session(
        &state.create,
        PersonaSessionRequest {
            id: Some(id),
            bot_id: Some(BotId::new_from_uuid(command.agent_id)),
            owner: Owner::User(user.clone()),
            origin: trigger_context::TriggerOrigin::Requested { by: user.clone() },
            repo_url: None,
            repo_branch: None,
            instructions: None,
            model: None,
            first_prompt: command.prompt.map(|prompt| FirstPrompt {
                prompter,
                ..FirstPrompt::text(prompt)
            }),
        },
    )
    .await
    .map_err(refusal)?;

    if let Some(task) = command.task_id {
        // The agent is already at work, so a failed link must not report the start as failed.
        if let Err(error) = state.tasks.link_task(session.id, &user, &task).await {
            tracing::warn!(error = ?error, "an extension's session was not linked to its task");
        }
    }
    Ok(())
}
