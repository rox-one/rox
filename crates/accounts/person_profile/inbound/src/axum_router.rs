//! Axum router for the living profile endpoints.

use std::sync::Arc;

use axum::{
    Json, Router,
    extract::{FromRef, Path, State},
    http::StatusCode,
    response::IntoResponse,
    routing::{delete, get, put},
};
use model_error_response::ErrorResponse;
use person_profile_core::{
    models::{
        Explanation, FactDetail, Facts, MAX_FACTS, PersonProfileError, ProfileState, Start, Topic,
    },
    ports::PersonProfileService,
};
use rox_authorization_core::ports::RoxAuthorizationService;
use rox_authorization_inbound::{
    AccountHolderOrInternal, RoxAuthorizationExtractor, RoxAuthorizationState,
};
use uuid::Uuid;

/// Router state for the living profile endpoints.
pub struct PersonProfileRouterState<S, Auth> {
    service: Arc<S>,
    authorization_state: RoxAuthorizationState<Auth>,
}

impl<S, Auth> Clone for PersonProfileRouterState<S, Auth> {
    fn clone(&self) -> Self {
        Self {
            service: self.service.clone(),
            authorization_state: self.authorization_state.clone(),
        }
    }
}

impl<S: PersonProfileService, Auth> PersonProfileRouterState<S, Auth> {
    /// Create router state from the shared service and authorization state.
    pub fn new(service: Arc<S>, authorization_state: RoxAuthorizationState<Auth>) -> Self {
        Self {
            service,
            authorization_state,
        }
    }
}

impl<S, Auth> FromRef<PersonProfileRouterState<S, Auth>> for RoxAuthorizationState<Auth> {
    fn from_ref(state: &PersonProfileRouterState<S, Auth>) -> Self {
        state.authorization_state.clone()
    }
}

/// Build the living profile router, nested under `/user`. Every route reads
/// and changes the caller's own profile only.
///
/// Routes:
/// - `GET /living-profile`: the profile at a glance, or that it is off.
/// - `PUT /living-profile`: switch it on, or change its sources.
/// - `DELETE /living-profile`: delete it and everything in it.
/// - `GET /living-profile/facts`: every fact, forgotten fact and closed topic.
/// - `POST /living-profile/facts`: tell something about oneself.
/// - `GET /living-profile/facts/{fact_id}`: one fact with what it rests on.
/// - `PUT /living-profile/facts/{fact_id}`: agree with a fact or rewrite it.
/// - `DELETE /living-profile/facts/{fact_id}`: forget a fact for good.
/// - `DELETE /living-profile/forgotten/{fact_id}`: delete a forgotten text.
/// - `PUT /living-profile/topics/{topic}`: close a topic or open it again.
/// - `PUT /living-profile/predictions/{prediction_id}`: explain a miss.
pub fn person_profile_router<S, Auth, T>(state: PersonProfileRouterState<S, Auth>) -> Router<T>
where
    S: PersonProfileService,
    Auth: RoxAuthorizationService,
    T: Send + Sync + 'static,
{
    Router::new()
        .route(
            "/living-profile",
            get(get_living_profile_handler::<S, Auth>)
                .put(put_living_profile_handler::<S, Auth>)
                .delete(delete_living_profile_handler::<S, Auth>),
        )
        .route(
            "/living-profile/facts",
            get(get_living_profile_facts_handler::<S, Auth>)
                .post(post_living_profile_fact_handler::<S, Auth>),
        )
        .route(
            "/living-profile/facts/{fact_id}",
            get(get_living_profile_fact_handler::<S, Auth>)
                .put(put_living_profile_fact_handler::<S, Auth>)
                .delete(delete_living_profile_fact_handler::<S, Auth>),
        )
        .route(
            "/living-profile/forgotten/{fact_id}",
            delete(delete_living_profile_forgotten_handler::<S, Auth>),
        )
        .route(
            "/living-profile/topics/{topic}",
            put(put_living_profile_topic_handler::<S, Auth>),
        )
        .route(
            "/living-profile/predictions/{prediction_id}",
            put(put_living_profile_prediction_handler::<S, Auth>),
        )
        .with_state(state)
}

/// Something the person says about themselves.
#[derive(Debug, serde::Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileTellFactRequest)]
pub struct TellFactRequest {
    /// The topic it answers.
    pub topic: Topic,
    /// What they say, at most 280 characters.
    pub text: String,
    /// Names the answer. Sending the same key again changes nothing.
    pub key: String,
}

/// Whether the person rewrites the fact they agree with.
#[derive(Debug, serde::Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileConfirmFactRequest)]
pub struct ConfirmFactRequest {
    /// The corrected fact; leave it out to agree with it as it is.
    #[serde(default)]
    pub text: Option<String>,
}

/// Whether the app leaves a topic alone.
#[derive(Debug, serde::Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileTopicRequest)]
pub struct TopicRequest {
    /// True to neither ask nor learn about it.
    pub closed: bool,
}

/// Why a prediction was wrong.
#[derive(Debug, serde::Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileExplainPredictionRequest)]
pub struct ExplainPredictionRequest {
    /// The reason.
    pub explanation: Explanation,
}

/// The caller's living profile at a glance, or that it is off.
#[utoipa::path(
    get,
    tag = "user",
    operation_id = "get_living_profile",
    path = "/user/living-profile",
    responses(
        (status = 200, body = ProfileState),
        (status = 401, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(err, skip_all)]
pub async fn get_living_profile_handler<S, Auth>(
    State(state): State<PersonProfileRouterState<S, Auth>>,
    user: RoxAuthorizationExtractor<Auth, AccountHolderOrInternal>,
) -> Result<Json<ProfileState>, PersonProfileApiError>
where
    S: PersonProfileService,
    Auth: RoxAuthorizationService,
{
    let user_id = &user.authorization.user.rox_user_id;

    Ok(Json(state.service.state(user_id).await?))
}

/// Switch the caller's living profile on, or change what it may learn from.
/// What was learned only from a source that is left out is deleted.
#[utoipa::path(
    put,
    tag = "user",
    operation_id = "put_living_profile",
    path = "/user/living-profile",
    request_body = Start,
    responses(
        (status = 200, body = ProfileState),
        (status = 400, body = ErrorResponse),
        (status = 401, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(skip_all)]
pub async fn put_living_profile_handler<S, Auth>(
    State(state): State<PersonProfileRouterState<S, Auth>>,
    user: RoxAuthorizationExtractor<Auth, AccountHolderOrInternal>,
    Json(body): Json<Start>,
) -> Result<Json<ProfileState>, PersonProfileApiError>
where
    S: PersonProfileService,
    Auth: RoxAuthorizationService,
{
    let user_id = &user.authorization.user.rox_user_id;

    Ok(Json(state.service.start(user_id, body).await?))
}

/// Switch the caller's living profile off and delete everything in it.
#[utoipa::path(
    delete,
    tag = "user",
    operation_id = "delete_living_profile",
    path = "/user/living-profile",
    responses(
        (status = 204),
        (status = 401, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(err, skip_all)]
pub async fn delete_living_profile_handler<S, Auth>(
    State(state): State<PersonProfileRouterState<S, Auth>>,
    user: RoxAuthorizationExtractor<Auth, AccountHolderOrInternal>,
) -> Result<StatusCode, PersonProfileApiError>
where
    S: PersonProfileService,
    Auth: RoxAuthorizationService,
{
    let user_id = &user.authorization.user.rox_user_id;
    state.service.stop(user_id).await?;

    Ok(StatusCode::NO_CONTENT)
}

/// Everything the caller's living profile knows, what it was told to forget,
/// and the topics it leaves alone.
#[utoipa::path(
    get,
    tag = "user",
    operation_id = "get_living_profile_facts",
    path = "/user/living-profile/facts",
    responses(
        (status = 200, body = Facts),
        (status = 401, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(err, skip_all)]
pub async fn get_living_profile_facts_handler<S, Auth>(
    State(state): State<PersonProfileRouterState<S, Auth>>,
    user: RoxAuthorizationExtractor<Auth, AccountHolderOrInternal>,
) -> Result<Json<Facts>, PersonProfileApiError>
where
    S: PersonProfileService,
    Auth: RoxAuthorizationService,
{
    let user_id = &user.authorization.user.rox_user_id;

    Ok(Json(state.service.facts(user_id).await?))
}

/// Store something the caller says about themselves as a confirmed fact.
#[utoipa::path(
    post,
    tag = "user",
    operation_id = "post_living_profile_fact",
    path = "/user/living-profile/facts",
    request_body = TellFactRequest,
    responses(
        (status = 204),
        (status = 400, body = ErrorResponse),
        (status = 401, body = ErrorResponse),
        (status = 404, body = ErrorResponse),
        (status = 409, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(topic = %body.topic))]
pub async fn post_living_profile_fact_handler<S, Auth>(
    State(state): State<PersonProfileRouterState<S, Auth>>,
    user: RoxAuthorizationExtractor<Auth, AccountHolderOrInternal>,
    Json(body): Json<TellFactRequest>,
) -> Result<StatusCode, PersonProfileApiError>
where
    S: PersonProfileService,
    Auth: RoxAuthorizationService,
{
    let user_id = &user.authorization.user.rox_user_id;
    state
        .service
        .tell(user_id, body.topic, body.text, body.key)
        .await?;

    Ok(StatusCode::NO_CONTENT)
}

/// One fact with what it rests on, how it changed and what was expected
/// because of it.
#[utoipa::path(
    get,
    tag = "user",
    operation_id = "get_living_profile_fact",
    path = "/user/living-profile/facts/{fact_id}",
    params(("fact_id" = Uuid, Path, description = "The fact")),
    responses(
        (status = 200, body = FactDetail),
        (status = 401, body = ErrorResponse),
        (status = 404, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(%fact_id))]
pub async fn get_living_profile_fact_handler<S, Auth>(
    State(state): State<PersonProfileRouterState<S, Auth>>,
    user: RoxAuthorizationExtractor<Auth, AccountHolderOrInternal>,
    Path(fact_id): Path<Uuid>,
) -> Result<Json<FactDetail>, PersonProfileApiError>
where
    S: PersonProfileService,
    Auth: RoxAuthorizationService,
{
    let user_id = &user.authorization.user.rox_user_id;

    Ok(Json(state.service.fact(user_id, fact_id).await?))
}

/// Agree with a fact, or rewrite it.
#[utoipa::path(
    put,
    tag = "user",
    operation_id = "put_living_profile_fact",
    path = "/user/living-profile/facts/{fact_id}",
    params(("fact_id" = Uuid, Path, description = "The fact")),
    request_body = ConfirmFactRequest,
    responses(
        (status = 200, body = FactDetail),
        (status = 400, body = ErrorResponse),
        (status = 401, body = ErrorResponse),
        (status = 404, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(%fact_id))]
pub async fn put_living_profile_fact_handler<S, Auth>(
    State(state): State<PersonProfileRouterState<S, Auth>>,
    user: RoxAuthorizationExtractor<Auth, AccountHolderOrInternal>,
    Path(fact_id): Path<Uuid>,
    Json(body): Json<ConfirmFactRequest>,
) -> Result<Json<FactDetail>, PersonProfileApiError>
where
    S: PersonProfileService,
    Auth: RoxAuthorizationService,
{
    let user_id = &user.authorization.user.rox_user_id;
    let fact = state.service.confirm(user_id, fact_id, body.text).await?;

    Ok(Json(fact))
}

/// Forget a fact. Only its text is kept, so that it is not learned again.
#[utoipa::path(
    delete,
    tag = "user",
    operation_id = "delete_living_profile_fact",
    path = "/user/living-profile/facts/{fact_id}",
    params(("fact_id" = Uuid, Path, description = "The fact")),
    responses(
        (status = 204),
        (status = 401, body = ErrorResponse),
        (status = 404, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(%fact_id))]
pub async fn delete_living_profile_fact_handler<S, Auth>(
    State(state): State<PersonProfileRouterState<S, Auth>>,
    user: RoxAuthorizationExtractor<Auth, AccountHolderOrInternal>,
    Path(fact_id): Path<Uuid>,
) -> Result<StatusCode, PersonProfileApiError>
where
    S: PersonProfileService,
    Auth: RoxAuthorizationService,
{
    let user_id = &user.authorization.user.rox_user_id;
    state.service.forget(user_id, fact_id).await?;

    Ok(StatusCode::NO_CONTENT)
}

/// Delete the kept text of a forgotten fact. The app may then learn it again.
#[utoipa::path(
    delete,
    tag = "user",
    operation_id = "delete_living_profile_forgotten",
    path = "/user/living-profile/forgotten/{fact_id}",
    params(("fact_id" = Uuid, Path, description = "The forgotten fact")),
    responses(
        (status = 204),
        (status = 401, body = ErrorResponse),
        (status = 404, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(%fact_id))]
pub async fn delete_living_profile_forgotten_handler<S, Auth>(
    State(state): State<PersonProfileRouterState<S, Auth>>,
    user: RoxAuthorizationExtractor<Auth, AccountHolderOrInternal>,
    Path(fact_id): Path<Uuid>,
) -> Result<StatusCode, PersonProfileApiError>
where
    S: PersonProfileService,
    Auth: RoxAuthorizationService,
{
    let user_id = &user.authorization.user.rox_user_id;
    state.service.erase_forgotten(user_id, fact_id).await?;

    Ok(StatusCode::NO_CONTENT)
}

/// Close a topic, so that the app neither asks nor learns about it, or open
/// it again.
#[utoipa::path(
    put,
    tag = "user",
    operation_id = "put_living_profile_topic",
    path = "/user/living-profile/topics/{topic}",
    params(("topic" = Topic, Path, description = "The topic")),
    request_body = TopicRequest,
    responses(
        (status = 204),
        (status = 400, body = ErrorResponse),
        (status = 401, body = ErrorResponse),
        (status = 404, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(%topic, closed = body.closed))]
pub async fn put_living_profile_topic_handler<S, Auth>(
    State(state): State<PersonProfileRouterState<S, Auth>>,
    user: RoxAuthorizationExtractor<Auth, AccountHolderOrInternal>,
    Path(topic): Path<Topic>,
    Json(body): Json<TopicRequest>,
) -> Result<StatusCode, PersonProfileApiError>
where
    S: PersonProfileService,
    Auth: RoxAuthorizationService,
{
    let user_id = &user.authorization.user.rox_user_id;
    state
        .service
        .set_topic_closed(user_id, topic, body.closed)
        .await?;

    Ok(StatusCode::NO_CONTENT)
}

/// Say why a prediction was wrong: an exception, or the fact no longer holds.
#[utoipa::path(
    put,
    tag = "user",
    operation_id = "put_living_profile_prediction",
    path = "/user/living-profile/predictions/{prediction_id}",
    params(("prediction_id" = Uuid, Path, description = "The prediction")),
    request_body = ExplainPredictionRequest,
    responses(
        (status = 204),
        (status = 401, body = ErrorResponse),
        (status = 404, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(%prediction_id))]
pub async fn put_living_profile_prediction_handler<S, Auth>(
    State(state): State<PersonProfileRouterState<S, Auth>>,
    user: RoxAuthorizationExtractor<Auth, AccountHolderOrInternal>,
    Path(prediction_id): Path<Uuid>,
    Json(body): Json<ExplainPredictionRequest>,
) -> Result<StatusCode, PersonProfileApiError>
where
    S: PersonProfileService,
    Auth: RoxAuthorizationService,
{
    let user_id = &user.authorization.user.rox_user_id;
    state
        .service
        .explain(user_id, prediction_id, body.explanation)
        .await?;

    Ok(StatusCode::NO_CONTENT)
}

/// HTTP response mapping for living profile use-case errors.
#[derive(Debug, thiserror::Error)]
#[error(transparent)]
pub struct PersonProfileApiError(#[from] PersonProfileError);

impl IntoResponse for PersonProfileApiError {
    fn into_response(self) -> axum::response::Response {
        let Self(error) = self;
        let (status_code, message) = match &error {
            PersonProfileError::Invalid(_) => (StatusCode::BAD_REQUEST, error.to_string()),
            PersonProfileError::NotFound => (StatusCode::NOT_FOUND, error.to_string()),
            PersonProfileError::Full => (
                StatusCode::CONFLICT,
                format!("a profile keeps at most {MAX_FACTS} facts"),
            ),
            PersonProfileError::Internal(_) => {
                tracing::error!(error=?error, "Living profile internal server error");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "internal server error".to_string(),
                )
            }
        };

        (
            status_code,
            Json(ErrorResponse {
                message: message.into(),
            }),
        )
            .into_response()
    }
}
