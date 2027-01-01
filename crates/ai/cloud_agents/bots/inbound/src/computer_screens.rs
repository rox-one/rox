//! The computer a personal bot has open: its screen, taking it over, handing it
//! back and turning it off.
//!
//! A screen's link lets whoever has it watch, so it is made anew for each
//! request, for the owner in person, and never cached or logged.

#[cfg(test)]
mod test;

use crate::browser_access::{BrowserAccessApiError, caller};
use axum::{
    Json, Router,
    extract::{FromRef, Path, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{delete, get, post},
};
use bots_core::{
    browser_access::ports::BrowserAccessRepo,
    computer_screens::{BotComputer, BotComputerScreenMode, ComputerScreenError, ComputerScreens},
    models::BotId,
};
use model_error_response::ErrorResponse;
use rox_authorization_core::ports::RoxAuthorizationService;
use rox_authorization_inbound::{RoxAuthorizationExtractor, RoxAuthorizationState, UserOnly};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use utoipa::ToSchema;
use uuid::Uuid;

/// State of [`computer_screens_router`].
pub struct ComputerScreensRouterState<Repo, Auth> {
    screens: Arc<ComputerScreens<Repo>>,
    authorization: RoxAuthorizationState<Auth>,
}

impl<Repo, Auth> ComputerScreensRouterState<Repo, Auth> {
    /// Serve `screens` to callers `authorization` admits.
    pub fn new(
        screens: Arc<ComputerScreens<Repo>>,
        authorization: RoxAuthorizationState<Auth>,
    ) -> Self {
        Self {
            screens,
            authorization,
        }
    }
}

impl<Repo, Auth> Clone for ComputerScreensRouterState<Repo, Auth> {
    fn clone(&self) -> Self {
        Self {
            screens: Arc::clone(&self.screens),
            authorization: self.authorization.clone(),
        }
    }
}

impl<Repo, Auth> FromRef<ComputerScreensRouterState<Repo, Auth>> for RoxAuthorizationState<Auth> {
    fn from_ref(state: &ComputerScreensRouterState<Repo, Auth>) -> Self {
        state.authorization.clone()
    }
}

/// A bot's computer, under `/bots/{bot_id}/computer`.
pub fn computer_screens_router<Repo, Auth, S>(
    state: ComputerScreensRouterState<Repo, Auth>,
) -> Router<S>
where
    Repo: BrowserAccessRepo,
    Auth: RoxAuthorizationService,
    S: Clone + Send + Sync + 'static,
{
    Router::new()
        .route(
            "/bots/{bot_id}/computer",
            get(get_bot_computer::<Repo, Auth>),
        )
        .route(
            "/bots/{bot_id}/computer/sessions/{computer_id}",
            delete(close_bot_computer::<Repo, Auth>),
        )
        .route(
            "/bots/{bot_id}/computer/sessions/{computer_id}/screen",
            post(open_bot_computer_screen::<Repo, Auth>),
        )
        .route(
            "/bots/{bot_id}/computer/sessions/{computer_id}/takeover",
            post(take_over_bot_computer::<Repo, Auth>),
        )
        .route(
            "/bots/{bot_id}/computer/sessions/{computer_id}/handback",
            post(hand_back_bot_computer::<Repo, Auth>),
        )
        .with_state(state)
}

/// How to open a computer's screen.
#[derive(Clone, Copy, Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OpenBotComputerScreen {
    /// Whether to look or also to use it.
    pub mode: BotComputerScreenMode,
}

/// A link to a computer's live screen. A secret: don't store or log it.
#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BotComputerScreen {
    /// Where the screen is, for a frame.
    pub url: String,
}

/// Why a request about a bot's computer failed.
#[derive(Debug)]
pub struct ComputerScreenApiError(ComputerScreenError);

impl From<ComputerScreenError> for ComputerScreenApiError {
    fn from(error: ComputerScreenError) -> Self {
        Self(error)
    }
}

impl IntoResponse for ComputerScreenApiError {
    fn into_response(self) -> Response {
        let message = self.0.to_string().into();
        let status = match self.0 {
            ComputerScreenError::Access(error) => {
                return BrowserAccessApiError::from(error).into_response();
            }
            ComputerScreenError::NotFound => StatusCode::NOT_FOUND,
            ComputerScreenError::Closed | ComputerScreenError::NotTaken => StatusCode::CONFLICT,
            ComputerScreenError::Unavailable => StatusCode::SERVICE_UNAVAILABLE,
            ComputerScreenError::Internal(error) => {
                tracing::error!(error = ?error, "a bot's computer failed");
                StatusCode::INTERNAL_SERVER_ERROR
            }
        };
        (status, Json(ErrorResponse { message })).into_response()
    }
}

type ApiResult<T> = Result<T, ComputerScreenApiError>;

/// Whether a personal bot can have a computer, and the one it has open.
#[utoipa::path(
    get, tag = "bots", operation_id = "get_bot_computer",
    path = "/bots/{bot_id}/computer",
    params(("bot_id" = Uuid, Path, description = "The personal bot")),
    responses(
        (status = 200, body = BotComputer),
        (status = 404, body = ErrorResponse),
    )
)]
pub async fn get_bot_computer<Repo: BrowserAccessRepo, Auth: RoxAuthorizationService>(
    State(state): State<ComputerScreensRouterState<Repo, Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOnly>,
    headers: HeaderMap,
    Path(bot_id): Path<BotId>,
) -> ApiResult<Json<BotComputer>> {
    let caller = caller(&user.authorization, &headers);
    Ok(Json(state.screens.computer(&caller, bot_id).await?))
}

/// Make a new link to the live screen of a personal bot's computer. Using the
/// screen takes a takeover first.
#[utoipa::path(
    post, tag = "bots", operation_id = "open_bot_computer_screen",
    path = "/bots/{bot_id}/computer/sessions/{computer_id}/screen",
    params(
        ("bot_id" = Uuid, Path, description = "The personal bot"),
        ("computer_id" = Uuid, Path, description = "The computer"),
    ),
    request_body = OpenBotComputerScreen,
    responses(
        (status = 200, body = BotComputerScreen),
        (status = 403, body = ErrorResponse, description = "Not the person in their own session"),
        (status = 404, body = ErrorResponse),
        (status = 409, body = ErrorResponse, description = "Turned off, or not taken over yet"),
        (status = 503, body = ErrorResponse),
    )
)]
pub async fn open_bot_computer_screen<Repo: BrowserAccessRepo, Auth: RoxAuthorizationService>(
    State(state): State<ComputerScreensRouterState<Repo, Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOnly>,
    headers: HeaderMap,
    Path((bot_id, computer_id)): Path<(BotId, Uuid)>,
    Json(request): Json<OpenBotComputerScreen>,
) -> ApiResult<Response> {
    let caller = caller(&user.authorization, &headers);
    let screen = state
        .screens
        .screen(&caller, bot_id, computer_id, request.mode)
        .await?;
    let body = BotComputerScreen {
        url: screen.into_secret_url(),
    };
    Ok(([(header::CACHE_CONTROL, "no-store")], Json(body)).into_response())
}

/// Take a personal bot's computer over. The bot's steps are refused until the
/// owner hands it back. Safe to repeat.
#[utoipa::path(
    post, tag = "bots", operation_id = "take_over_bot_computer",
    path = "/bots/{bot_id}/computer/sessions/{computer_id}/takeover",
    params(
        ("bot_id" = Uuid, Path, description = "The personal bot"),
        ("computer_id" = Uuid, Path, description = "The computer"),
    ),
    responses(
        (status = 204),
        (status = 403, body = ErrorResponse, description = "Not the person in their own session"),
        (status = 404, body = ErrorResponse),
        (status = 409, body = ErrorResponse, description = "The computer is turned off"),
    )
)]
pub async fn take_over_bot_computer<Repo: BrowserAccessRepo, Auth: RoxAuthorizationService>(
    State(state): State<ComputerScreensRouterState<Repo, Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOnly>,
    headers: HeaderMap,
    Path((bot_id, computer_id)): Path<(BotId, Uuid)>,
) -> ApiResult<StatusCode> {
    let caller = caller(&user.authorization, &headers);
    state
        .screens
        .take_over(&caller, bot_id, computer_id)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Give a personal bot its computer back. Every link to its screen made before
/// stops working.
#[utoipa::path(
    post, tag = "bots", operation_id = "hand_back_bot_computer",
    path = "/bots/{bot_id}/computer/sessions/{computer_id}/handback",
    params(
        ("bot_id" = Uuid, Path, description = "The personal bot"),
        ("computer_id" = Uuid, Path, description = "The computer"),
    ),
    responses(
        (status = 204),
        (status = 403, body = ErrorResponse, description = "Not the person in their own session"),
        (status = 404, body = ErrorResponse),
        (status = 409, body = ErrorResponse, description = "Turned off, or not taken over"),
        (status = 503, body = ErrorResponse),
    )
)]
pub async fn hand_back_bot_computer<Repo: BrowserAccessRepo, Auth: RoxAuthorizationService>(
    State(state): State<ComputerScreensRouterState<Repo, Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOnly>,
    headers: HeaderMap,
    Path((bot_id, computer_id)): Path<(BotId, Uuid)>,
) -> ApiResult<StatusCode> {
    let caller = caller(&user.authorization, &headers);
    state
        .screens
        .hand_back(&caller, bot_id, computer_id)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Turn a personal bot's computer off; everything on it is lost. Safe to
/// repeat.
#[utoipa::path(
    delete, tag = "bots", operation_id = "close_bot_computer",
    path = "/bots/{bot_id}/computer/sessions/{computer_id}",
    params(
        ("bot_id" = Uuid, Path, description = "The personal bot"),
        ("computer_id" = Uuid, Path, description = "The computer"),
    ),
    responses(
        (status = 204),
        (status = 404, body = ErrorResponse),
        (status = 503, body = ErrorResponse),
    )
)]
pub async fn close_bot_computer<Repo: BrowserAccessRepo, Auth: RoxAuthorizationService>(
    State(state): State<ComputerScreensRouterState<Repo, Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOnly>,
    headers: HeaderMap,
    Path((bot_id, computer_id)): Path<(BotId, Uuid)>,
) -> ApiResult<StatusCode> {
    let caller = caller(&user.authorization, &headers);
    state.screens.close(&caller, bot_id, computer_id).await?;
    Ok(StatusCode::NO_CONTENT)
}
