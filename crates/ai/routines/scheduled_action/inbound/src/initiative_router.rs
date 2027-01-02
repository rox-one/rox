//! Whether a user's bot looks for things to propose on its own, and what the
//! user did with what it brought, over HTTP.

use axum::extract::{FromRef, Path, State, rejection::JsonRejection};
use axum::http::{HeaderMap, StatusCode};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use bots_core::models::BotId;
use chrono::Utc;
use rox_authorization_core::ports::RoxAuthorizationService;
use rox_authorization_inbound::{RoxAuthorizationExtractor, RoxAuthorizationState, UserOrInternal};
use rox_uuid::Uuid;
use scheduled_action_core::initiative::answers::{
    BroughtProposal, InitiativeAnswers, LookRecord, ProposalAnswer, Refusal,
};
use scheduled_action_core::initiative::questions::{AskedQuestion, QuestionAnswer, Questions};
use scheduled_action_core::initiative::settings::InitiativeChange;
use scheduled_action_core::initiative::{Initiative, InitiativeSettings};

use crate::axum_router::{ScheduledActionApiError, requester};

#[cfg(test)]
mod test;

/// What the initiative routes run on.
pub struct InitiativeRouterState<Auth> {
    /// The bots' settings.
    pub settings: InitiativeSettings,
    /// What their owners do with what they bring.
    pub answers: InitiativeAnswers,
    /// What the bots ask their owners, and the answers.
    pub questions: Questions,
    /// Who asks.
    pub authorization_state: RoxAuthorizationState<Auth>,
}

impl<Auth> Clone for InitiativeRouterState<Auth> {
    fn clone(&self) -> Self {
        Self {
            settings: self.settings.clone(),
            answers: self.answers.clone(),
            questions: self.questions.clone(),
            authorization_state: self.authorization_state.clone(),
        }
    }
}

impl<Auth> FromRef<InitiativeRouterState<Auth>> for RoxAuthorizationState<Auth> {
    fn from_ref(state: &InitiativeRouterState<Auth>) -> Self {
        state.authorization_state.clone()
    }
}

/// The routes that read and set it.
pub fn initiative_router<Auth, St>(state: InitiativeRouterState<Auth>) -> Router<St>
where
    Auth: RoxAuthorizationService,
    St: Send + Sync,
{
    Router::new()
        .route(
            "/scheduled-actions/initiative/bots/{bot_id}",
            get(get_initiative::<Auth>).put(set_initiative::<Auth>),
        )
        .route(
            "/scheduled-actions/initiative/bots/{bot_id}/proposals",
            get(list_proposals::<Auth>),
        )
        .route(
            "/scheduled-actions/initiative/bots/{bot_id}/refusals",
            get(list_refusals::<Auth>),
        )
        .route(
            "/scheduled-actions/initiative/bots/{bot_id}/looks",
            get(list_looks::<Auth>),
        )
        .route(
            "/scheduled-actions/initiative/proposals/{proposal_id}/answer",
            post(answer_proposal::<Auth>),
        )
        .route(
            "/scheduled-actions/initiative/refusals/{refusal_id}",
            delete(forget_refusal::<Auth>),
        )
        .route(
            "/scheduled-actions/initiative/bots/{bot_id}/questions",
            get(list_questions::<Auth>),
        )
        .route(
            "/scheduled-actions/initiative/questions/{question_id}/answer",
            post(answer_question::<Auth>),
        )
        .with_state(state)
}

#[utoipa::path(
    get,
    path = "/scheduled-actions/initiative/bots/{bot_id}",
    tag = "scheduled actions",
    operation_id = "get_bot_initiative",
    params(("bot_id" = String, Path, description = "ID of one of the user's personal bots")),
    responses(
        (status = 200, body = Initiative),
        (status = 401, body = String),
        (status = 404, body = String, description = "No such bot"),
    )
)]
/// Whether one of the user's bots looks through their services on its own and
/// proposes things in its chat, when it looks and what it may bring.
pub async fn get_initiative<Auth>(
    State(state): State<InitiativeRouterState<Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOrInternal>,
    Path(bot_id): Path<Uuid>,
) -> Result<Json<Initiative>, ScheduledActionApiError>
where
    Auth: RoxAuthorizationService,
{
    let initiative = state
        .settings
        .get(
            &user.authorization.user.rox_user_id,
            BotId::new_from_uuid(bot_id),
        )
        .await?;
    Ok(Json(initiative))
}

#[utoipa::path(
    put,
    path = "/scheduled-actions/initiative/bots/{bot_id}",
    tag = "scheduled actions",
    operation_id = "set_bot_initiative",
    params(("bot_id" = String, Path, description = "ID of one of the user's personal bots")),
    request_body = InitiativeChange,
    responses(
        (status = 200, body = Initiative),
        (status = 400, body = String, description = "The settings don't fit together"),
        (status = 401, body = String),
        (status = 403, body = String, description = "A program asked to turn it on or change its plan; only the owner may"),
        (status = 404, body = String, description = "No such bot"),
    )
)]
/// Let one of the user's bots look for things to propose, say when and which,
/// or stop it.
pub async fn set_initiative<Auth>(
    State(state): State<InitiativeRouterState<Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOrInternal>,
    Path(bot_id): Path<Uuid>,
    headers: HeaderMap,
    body: Result<Json<InitiativeChange>, JsonRejection>,
) -> Result<Json<Initiative>, ScheduledActionApiError>
where
    Auth: RoxAuthorizationService,
{
    let Json(change) = body.map_err(ScheduledActionApiError::InvalidRequest)?;
    let initiative = state
        .settings
        .set(
            requester(Some(&user.authorization), &headers),
            &user.authorization.user.rox_user_id,
            BotId::new_from_uuid(bot_id),
            change,
        )
        .await?;
    Ok(Json(initiative))
}

#[utoipa::path(
    get,
    path = "/scheduled-actions/initiative/bots/{bot_id}/proposals",
    tag = "scheduled actions",
    operation_id = "list_bot_initiative_proposals",
    params(("bot_id" = String, Path, description = "ID of one of the user's personal bots")),
    responses(
        (status = 200, body = Vec<BroughtProposal>),
        (status = 401, body = String),
        (status = 404, body = String, description = "No such bot"),
    )
)]
/// What one of the user's bots brought lately on its own, the newest first,
/// with the user's answers.
pub async fn list_proposals<Auth>(
    State(state): State<InitiativeRouterState<Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOrInternal>,
    Path(bot_id): Path<Uuid>,
) -> Result<Json<Vec<BroughtProposal>>, ScheduledActionApiError>
where
    Auth: RoxAuthorizationService,
{
    let bot = BotId::new_from_uuid(bot_id);
    let owner = &user.authorization.user.rox_user_id;
    Ok(Json(state.answers.recent(owner, bot).await?))
}

#[utoipa::path(
    get,
    path = "/scheduled-actions/initiative/bots/{bot_id}/refusals",
    tag = "scheduled actions",
    operation_id = "list_bot_initiative_refusals",
    params(("bot_id" = String, Path, description = "ID of one of the user's personal bots")),
    responses(
        (status = 200, body = Vec<Refusal>),
        (status = 401, body = String),
        (status = 404, body = String, description = "No such bot"),
    )
)]
/// What the user told one of their bots not to bring, the latest first.
pub async fn list_refusals<Auth>(
    State(state): State<InitiativeRouterState<Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOrInternal>,
    Path(bot_id): Path<Uuid>,
) -> Result<Json<Vec<Refusal>>, ScheduledActionApiError>
where
    Auth: RoxAuthorizationService,
{
    let bot = BotId::new_from_uuid(bot_id);
    let owner = &user.authorization.user.rox_user_id;
    Ok(Json(state.answers.refused(owner, bot).await?))
}

#[utoipa::path(
    get,
    path = "/scheduled-actions/initiative/bots/{bot_id}/looks",
    tag = "scheduled actions",
    operation_id = "list_bot_initiative_looks",
    params(("bot_id" = String, Path, description = "ID of one of the user's personal bots")),
    responses(
        (status = 200, body = Vec<LookRecord>),
        (status = 401, body = String),
        (status = 404, body = String, description = "No such bot"),
    )
)]
/// The last looks one of the user's bots took on its own, the newest first,
/// and why it kept silent.
pub async fn list_looks<Auth>(
    State(state): State<InitiativeRouterState<Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOrInternal>,
    Path(bot_id): Path<Uuid>,
) -> Result<Json<Vec<LookRecord>>, ScheduledActionApiError>
where
    Auth: RoxAuthorizationService,
{
    let bot = BotId::new_from_uuid(bot_id);
    let owner = &user.authorization.user.rox_user_id;
    Ok(Json(state.answers.looks(owner, bot).await?))
}

#[utoipa::path(
    post,
    path = "/scheduled-actions/initiative/proposals/{proposal_id}/answer",
    tag = "scheduled actions",
    operation_id = "answer_bot_initiative_proposal",
    params(("proposal_id" = String, Path, description = "ID of something one of the user's bots brought")),
    request_body = ProposalAnswer,
    responses(
        (status = 200, body = BroughtProposal),
        (status = 400, body = String),
        (status = 401, body = String),
        (status = 403, body = String, description = "A program asked; only the owner may"),
        (status = 404, body = String, description = "No such proposal"),
        (status = 409, body = String, description = "It was answered already"),
    )
)]
/// Answer something a bot brought: ask for it, put it off, refuse it for good,
/// or take the answer back. Asking for it only records that: the bot starts
/// when the user writes so in its chat.
pub async fn answer_proposal<Auth>(
    State(state): State<InitiativeRouterState<Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOrInternal>,
    Path(proposal_id): Path<Uuid>,
    headers: HeaderMap,
    body: Result<Json<ProposalAnswer>, JsonRejection>,
) -> Result<Json<BroughtProposal>, ScheduledActionApiError>
where
    Auth: RoxAuthorizationService,
{
    let Json(answer) = body.map_err(ScheduledActionApiError::InvalidRequest)?;
    let answered = state
        .answers
        .answer(
            requester(Some(&user.authorization), &headers),
            &user.authorization.user.rox_user_id,
            proposal_id,
            answer,
            Utc::now(),
        )
        .await?;
    Ok(Json(answered))
}

#[utoipa::path(
    delete,
    path = "/scheduled-actions/initiative/refusals/{refusal_id}",
    tag = "scheduled actions",
    operation_id = "forget_bot_initiative_refusal",
    params(("refusal_id" = String, Path, description = "ID of something the user told a bot not to bring")),
    responses(
        (status = 204),
        (status = 401, body = String),
        (status = 403, body = String, description = "A program asked; only the owner may"),
        (status = 404, body = String, description = "No such refusal"),
    )
)]
/// Let a bot bring again what the user refused.
pub async fn forget_refusal<Auth>(
    State(state): State<InitiativeRouterState<Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOrInternal>,
    Path(refusal_id): Path<Uuid>,
    headers: HeaderMap,
) -> Result<StatusCode, ScheduledActionApiError>
where
    Auth: RoxAuthorizationService,
{
    state
        .answers
        .forget_refusal(
            requester(Some(&user.authorization), &headers),
            &user.authorization.user.rox_user_id,
            refusal_id,
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    get,
    path = "/scheduled-actions/initiative/bots/{bot_id}/questions",
    tag = "scheduled actions",
    operation_id = "list_bot_initiative_questions",
    params(("bot_id" = String, Path, description = "ID of one of the user's personal bots")),
    responses(
        (status = 200, body = Vec<AskedQuestion>),
        (status = 401, body = String),
        (status = 404, body = String, description = "No such bot"),
    )
)]
/// What one of the user's bots asked them about themselves, the newest first.
/// The answers are in the user's living profile. Switching the profile off
/// deletes the questions.
pub async fn list_questions<Auth>(
    State(state): State<InitiativeRouterState<Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOrInternal>,
    Path(bot_id): Path<Uuid>,
) -> Result<Json<Vec<AskedQuestion>>, ScheduledActionApiError>
where
    Auth: RoxAuthorizationService,
{
    let bot = BotId::new_from_uuid(bot_id);
    let owner = &user.authorization.user.rox_user_id;
    Ok(Json(state.questions.recent(owner, bot).await?))
}

#[utoipa::path(
    post,
    path = "/scheduled-actions/initiative/questions/{question_id}/answer",
    tag = "scheduled actions",
    operation_id = "answer_bot_initiative_question",
    params(("question_id" = String, Path, description = "ID of something one of the user's bots asked")),
    request_body = QuestionAnswer,
    responses(
        (status = 200, body = AskedQuestion),
        (status = 400, body = String, description = "The answer is empty or too long"),
        (status = 401, body = String),
        (status = 403, body = String, description = "A program asked; only the owner may"),
        (status = 404, body = String, description = "No such question, or the user's living profile is off"),
        (status = 409, body = String, description = "It was answered already"),
        (status = 422, body = String, description = "The living profile holds no more facts"),
    )
)]
/// Answer a question of a bot, which keeps the answer in the user's living
/// profile, or close its topic so that nobody asks about it again.
pub async fn answer_question<Auth>(
    State(state): State<InitiativeRouterState<Auth>>,
    user: RoxAuthorizationExtractor<Auth, UserOrInternal>,
    Path(question_id): Path<Uuid>,
    headers: HeaderMap,
    body: Result<Json<QuestionAnswer>, JsonRejection>,
) -> Result<Json<AskedQuestion>, ScheduledActionApiError>
where
    Auth: RoxAuthorizationService,
{
    let Json(answer) = body.map_err(ScheduledActionApiError::InvalidRequest)?;
    let answered = state
        .questions
        .answer(
            requester(Some(&user.authorization), &headers),
            &user.authorization.user.rox_user_id,
            question_id,
            answer,
        )
        .await?;
    Ok(Json(answered))
}
