//! Independent, owner-personal-session-only iCloud read API. No generic
//! calendar mutation, email-link, sharing, agent or service-token route.
use super::context::AuthorizationService;
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, FromRef, Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post, put},
};
use calendar_events_core::{
    independent_connection::{
        IndependentConnectionError, IndependentConnectionScope, IndependentConnectionStatus,
    },
    models::{EventStatus, EventTime},
};
use calendar_events_outbound::{
    icloud_caldav::{
        CalDavError, ICloudCalDav,
        writes::{SimpleICloudEvent, SimpleICloudPatch, SimpleWriteError},
    },
    icloud_connection::{ICloudConnectionSummary, ICloudCredentials, PgICloudConnections},
    icloud_projection::{ICloudProjectionRange, PgICloudProjection},
    icloud_sync::{DueICloudCollection, ICloudCollectionSummary, ICloudReadReason, PgICloudSync},
    icloud_writes::{ICloudWriteRequest, ICloudWriteStatus, PgICloudWrites},
};
use chrono::{DateTime, Duration, NaiveDate, Utc};
use rox_authorization_inbound::{
    AccountHolderOrInternal, RoxAuthorizationExtractor, RoxAuthorizationState, is_in_person,
};
use rox_kms::{AwsKms, KmsKeyId, SecretString};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use std::sync::Arc;
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;
use zeroize::Zeroize;
mod pilot;
pub use pilot::ICloudPilotGate;

/// Configured read-only iCloud host. Only built under the explicit default-off
/// rollout gate with a dedicated encryption key.
pub struct ICloudHost {
    db: PgPool,
    store: PgICloudConnections<AwsKms>,
    sync: PgICloudSync,
    projection: PgICloudProjection,
    transport: ICloudCalDav,
    discovery_slots: Semaphore,
    gate: ICloudPilotGate,
    writes: PgICloudWrites,
    write_slots: Semaphore,
}
impl ICloudHost {
    /// Construct read-only provider state, without contacting Apple.
    pub fn new(
        db: PgPool,
        kms: AwsKms,
        key: KmsKeyId,
        gate: ICloudPilotGate,
    ) -> Result<Self, CalDavError> {
        Ok(Self {
            db: db.clone(),
            store: PgICloudConnections::new(db.clone(), kms, key),
            sync: PgICloudSync(db.clone()),
            projection: PgICloudProjection(db.clone()),
            writes: PgICloudWrites::new(db, gate.any_writes()),
            gate,
            write_slots: Semaphore::new(8),
            transport: ICloudCalDav::new()?,
            discovery_slots: Semaphore::new(8),
        })
    }
    /// Periodic bounded private reads. Competing replicas use durable leases;
    /// cancellation does not erase provider state or advance a cursor.
    pub async fn run_due(self: Arc<Self>, cancel: CancellationToken) {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(30));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            tokio::select! {_ = cancel.cancelled()=>return,_ = interval.tick()=>{}}
            let work = match self.sync.due(self.gate.read_owner_ids(), 12).await {
                Ok(work) => work,
                Err(_) => {
                    tracing::warn!("iCloud calendar due query unavailable");
                    continue;
                }
            };
            if self.gate.any_writes() && self.writes.expire_receipts().await.is_err() {
                tracing::warn!("iCloud receipt maintenance temporarily unavailable");
            }
            for job in work {
                if !self.gate.can_read(job.scope.owner) {
                    continue;
                }
                let now = Utc::now();
                tokio::select! {
                   _ = cancel.cancelled()=>return,
                   result=self.read_due(&job,now)=>{
                      if matches!(result,Err(IndependentConnectionError::Unavailable)){tracing::warn!("iCloud calendar read temporarily unavailable")}
                   }
                }
            }
        }
    }
    async fn read_due(
        &self,
        job: &DueICloudCollection,
        now: DateTime<Utc>,
    ) -> Result<(), IndependentConnectionError> {
        let lease = self
            .sync
            .claim(&job.scope, job.collection, ICloudReadReason::Due)
            .await?;
        self.sync
            .sync_window(
                &self.store,
                &self.transport,
                lease,
                now - Duration::days(90),
                now + Duration::days(180),
            )
            .await
    }
    async fn admit_discovery(&self, owner: &Owner) -> Result<(), ApiError> {
        // Bound attempts across replicas by canonical owner, without storing the
        // external Apple login or secret. Each owner has five attempts per 10min.
        let admitted:Option<i32>=sqlx::query_scalar(r#"
       INSERT INTO calendar_icloud_enrollment_limits(owner_uuid,window_started_at,attempts)
       SELECT u.rox_user_id,clock_timestamp(),1 FROM "User" u
       WHERE u.id=$2 AND u.rox_user_id=$1 AND NOT COALESCE(u."isAgent",false)
         AND NOT EXISTS (
            SELECT 1 FROM account_user_links link JOIN accounts account ON account.id=link.account_id
            WHERE (link.user_profile_id=u.id OR link.rox_user_id=u.rox_user_id)
              AND account.status IN ('closed','suspended'))
       ON CONFLICT(owner_uuid) DO UPDATE SET
          window_started_at=CASE WHEN calendar_icloud_enrollment_limits.window_started_at+interval '10 minutes'<=clock_timestamp()
              THEN clock_timestamp() ELSE calendar_icloud_enrollment_limits.window_started_at END,
          attempts=CASE WHEN calendar_icloud_enrollment_limits.window_started_at+interval '10 minutes'<=clock_timestamp()
              THEN 1 ELSE calendar_icloud_enrollment_limits.attempts+1 END
       WHERE calendar_icloud_enrollment_limits.window_started_at+interval '10 minutes'<=clock_timestamp() OR calendar_icloud_enrollment_limits.attempts<5
       RETURNING attempts
    "#).bind(owner.id).bind(&owner.actor).fetch_optional(&self.db).await.map_err(|_|ApiError::Unavailable)?;
        if admitted.is_none() {
            return Err(ApiError::RateLimited);
        }
        Ok(())
    }
    async fn ensure(
        &self,
        scope: &IndependentConnectionScope,
        requires_active: bool,
    ) -> Result<(), ApiError> {
        let rows = self.store.list(scope.owner, &scope.actor).await?;
        if rows.iter().any(|r| {
            r.id == scope.connection
                && r.generation == scope.generation
                && (!requires_active || r.status == IndependentConnectionStatus::Active)
        }) {
            Ok(())
        } else {
            Err(ApiError::Changed)
        }
    }
    async fn connected(
        &self,
        scope: &IndependentConnectionScope,
    ) -> Result<ConnectedResponse, ApiError> {
        Ok(ConnectedResponse {
            connection_id: scope.connection,
            generation: scope.generation,
            calendars: self
                .sync
                .list(scope)
                .await?
                .into_iter()
                .map(|v| CollectionDto::from_summary(v, self.gate.can_write(scope.owner)))
                .collect(),
        })
    }
}

#[derive(Clone)]
struct RouteState {
    host: Option<Arc<ICloudHost>>,
    authorization_state: RoxAuthorizationState<AuthorizationService>,
}
impl FromRef<RouteState> for RoxAuthorizationState<AuthorizationService> {
    fn from_ref(state: &RouteState) -> Self {
        state.authorization_state.clone()
    }
}
type Auth = RoxAuthorizationExtractor<AuthorizationService, AccountHolderOrInternal>;
struct Owner {
    id: Uuid,
    actor: String,
}
impl Owner {
    fn from_auth(auth: &Auth, headers: &HeaderMap) -> Result<Self, ApiError> {
        let user = &auth.authorization.user;
        if !is_in_person(user, headers) {
            return Err(ApiError::Forbidden);
        }
        let id =
            Uuid::parse_str(&user.user_context.fusion_user_id).map_err(|_| ApiError::Forbidden)?;
        Ok(Self {
            id,
            actor: user.rox_user_id.to_string(),
        })
    }
    fn scope(
        &self,
        connection: Uuid,
        generation: i64,
    ) -> Result<IndependentConnectionScope, ApiError> {
        let scope = IndependentConnectionScope {
            owner: self.id,
            actor: self.actor.clone(),
            connection,
            generation,
        };
        scope.validate()?;
        Ok(scope)
    }
}
impl RouteState {
    fn host(&self, owner: &Owner) -> Result<&ICloudHost, ApiError> {
        self.host
            .as_deref()
            .filter(|host| host.gate.can_read(owner.id))
            .ok_or(ApiError::Disabled)
    }
}
#[derive(Debug)]
enum ApiError {
    Disabled,
    Forbidden,
    Invalid,
    Changed,
    RateLimited,
    Reauth,
    Unavailable,
    Incomplete,
    WriteDisabled,
    WriteUnsupported,
    WriteConflict,
    WriteUncertain,
    WriteRateLimited,
}
impl From<SimpleWriteError> for ApiError {
    fn from(error: SimpleWriteError) -> Self {
        match error {
            SimpleWriteError::Unsupported => Self::WriteUnsupported,
            SimpleWriteError::Invalid => Self::Invalid,
            SimpleWriteError::Conflict => Self::WriteConflict,
            SimpleWriteError::Uncertain => Self::WriteUncertain,
            SimpleWriteError::ReauthRequired => Self::Reauth,
            SimpleWriteError::Unavailable => Self::Unavailable,
            SimpleWriteError::RateLimited => Self::WriteRateLimited,
        }
    }
}
impl From<IndependentConnectionError> for ApiError {
    fn from(e: IndependentConnectionError) -> Self {
        match e {
            IndependentConnectionError::Invalid => Self::Invalid,
            IndependentConnectionError::Changed => Self::Changed,
            IndependentConnectionError::Unavailable => Self::Unavailable,
        }
    }
}
impl From<CalDavError> for ApiError {
    fn from(e: CalDavError) -> Self {
        match e {
            CalDavError::ReauthRequired => Self::Reauth,
            CalDavError::InvalidRequest => Self::Invalid,
            CalDavError::Incomplete | CalDavError::TooLarge | CalDavError::InvalidResponse => {
                Self::Incomplete
            }
            _ => Self::Unavailable,
        }
    }
}
impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, code, message) = match self {
            Self::Disabled => (
                StatusCode::NOT_FOUND,
                "disabled",
                "iCloud read-only calendar is not enabled",
            ),
            Self::Forbidden => (
                StatusCode::FORBIDDEN,
                "personal_session_required",
                "Use your own signed-in session",
            ),
            Self::Invalid => (
                StatusCode::BAD_REQUEST,
                "invalid_request",
                "Invalid calendar request",
            ),
            Self::Changed => (
                StatusCode::CONFLICT,
                "connection_changed",
                "Calendar connection changed, is unavailable or sync is already pending",
            ),
            Self::RateLimited => (
                StatusCode::TOO_MANY_REQUESTS,
                "rate_limited",
                "Too many discovery attempts; try again later",
            ),
            Self::Reauth => (
                StatusCode::UNPROCESSABLE_ENTITY,
                "provider_auth_required",
                "Apple rejected the credentials; check your Apple Account and app-specific password",
            ),
            Self::Unavailable => (
                StatusCode::SERVICE_UNAVAILABLE,
                "unavailable",
                "iCloud calendar temporarily unavailable",
            ),
            Self::WriteRateLimited => (
                StatusCode::TOO_MANY_REQUESTS,
                "write_rate_limited",
                "Too many iCloud calendar changes; try again later",
            ),
            Self::WriteDisabled => (
                StatusCode::NOT_FOUND,
                "writes_disabled",
                "iCloud calendar editing is not enabled",
            ),
            Self::WriteUnsupported => (
                StatusCode::FORBIDDEN,
                "write_unsupported",
                "This iCloud event or collection does not support editing",
            ),
            Self::WriteConflict => (
                StatusCode::CONFLICT,
                "write_conflict",
                "iCloud event changed; reload before editing",
            ),
            Self::WriteUncertain => (
                StatusCode::CONFLICT,
                "write_uncertain",
                "iCloud write outcome is uncertain; check the same operation before retrying",
            ),
            Self::Incomplete => (
                StatusCode::BAD_GATEWAY,
                "incomplete_provider_response",
                "Apple returned incomplete or unsupported calendar data",
            ),
        };
        (
            status,
            Json(serde_json::json!({"code":code,"message":message})),
        )
            .into_response()
    }
}
/// Register the independent owner-only read lane. Availability remains false
/// when disabled; all other operations fail closed.
pub(super) fn router<T: Send + Sync + 'static>(
    host: Option<Arc<ICloudHost>>,
    authorization_state: RoxAuthorizationState<AuthorizationService>,
) -> Router<T> {
    Router::new()
        .route("/icloud/availability", get(availability))
        .route("/icloud/connections", get(connections))
        .route("/icloud/connect", post(connect))
        .route("/icloud/{id}/reconnect", post(reconnect))
        .route("/icloud/{id}/disconnect", post(disconnect))
        .route("/icloud/{id}/discover", post(discover))
        .route("/icloud/{id}/calendars", get(calendars))
        .route(
            "/icloud/{id}/calendars/{collection}/selection",
            put(selection),
        )
        .route("/icloud/{id}/calendars/{collection}/sync", post(sync))
        .route("/icloud/{id}/events", post(events))
        .route(
            "/icloud/{id}/calendars/{collection}/write",
            post(write_event),
        )
        .layer(DefaultBodyLimit::max(16 * 1024))
        .with_state(RouteState {
            host,
            authorization_state,
        })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Availability {
    enabled: bool,
    writes_enabled: bool,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ConnectionDto {
    id: Uuid,
    login: String,
    generation: i64,
    status: &'static str,
}
impl From<ICloudConnectionSummary> for ConnectionDto {
    fn from(v: ICloudConnectionSummary) -> Self {
        Self {
            id: v.id,
            login: v.login,
            generation: v.generation,
            status: match v.status {
                IndependentConnectionStatus::Active => "active",
                IndependentConnectionStatus::ReauthRequired => "reauth_required",
                IndependentConnectionStatus::Disconnected => "disconnected",
            },
        }
    }
}
#[derive(Serialize)]
struct ConnectionsResponse {
    connections: Vec<ConnectionDto>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CollectionDto {
    id: Uuid,
    display_name: String,
    selected: bool,
    last_synced_at: Option<DateTime<Utc>>,
    can_create: bool,
    can_update: bool,
    can_delete: bool,
    reconcile_pending: bool,
}
impl CollectionDto {
    fn from_summary(v: ICloudCollectionSummary, writes_enabled: bool) -> Self {
        Self {
            id: v.id,
            display_name: v.display_name,
            selected: v.selected,
            last_synced_at: v.last_synced_at,
            can_create: writes_enabled && v.selected && v.can_create,
            can_update: writes_enabled && v.selected && v.can_update,
            can_delete: writes_enabled && v.selected && v.can_delete,
            reconcile_pending: v.reconcile_pending,
        }
    }
}
#[derive(Serialize)]
struct CollectionsResponse {
    calendars: Vec<CollectionDto>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ConnectedResponse {
    connection_id: Uuid,
    generation: i64,
    calendars: Vec<CollectionDto>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ConnectInput {
    login: String,
    app_password: String,
}
impl Drop for ConnectInput {
    fn drop(&mut self) {
        self.app_password.zeroize();
    }
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ReconnectInput {
    generation: i64,
    login: String,
    app_password: String,
}
impl Drop for ReconnectInput {
    fn drop(&mut self) {
        self.app_password.zeroize();
    }
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct GenerationInput {
    generation: i64,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SelectionInput {
    generation: i64,
    selected: bool,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SyncInput {
    generation: i64,
    starts_at: DateTime<Utc>,
    ends_at: DateTime<Utc>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct EventInput {
    generation: i64,
    starts_at: DateTime<Utc>,
    ends_at: DateTime<Utc>,
    start_date: NaiveDate,
    end_date: NaiveDate,
    floating_zone: Option<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EventDto {
    collection_id: Uuid,
    id: Uuid,
    key: String,
    time: EventTime,
    title: Option<String>,
    description: Option<String>,
    location: Option<String>,
    status: EventStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    write_ref: Option<WriteRef>,
}
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct WriteRef {
    connection_id: Uuid,
    generation: i64,
    resource_id: Uuid,
    etag: String,
    can_update: bool,
    can_delete: bool,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EventsResponse {
    events: Vec<EventDto>,
    unreadable_resources: u32,
    sync_pending: bool,
    partial_coverage: bool,
}
#[derive(Serialize)]
struct GenerationResponse {
    generation: i64,
}

#[tracing::instrument(skip_all)]
async fn availability(
    State(state): State<RouteState>,
    auth: Auth,
    headers: HeaderMap,
) -> Result<Json<Availability>, ApiError> {
    let owner = Owner::from_auth(&auth, &headers)?;
    Ok(Json(Availability {
        enabled: state
            .host
            .as_ref()
            .is_some_and(|host| host.gate.can_read(owner.id)),
        writes_enabled: state
            .host
            .as_ref()
            .is_some_and(|host| host.gate.can_write(owner.id)),
    }))
}
#[tracing::instrument(skip_all)]
async fn connections(
    State(state): State<RouteState>,
    auth: Auth,
    headers: HeaderMap,
) -> Result<Json<ConnectionsResponse>, ApiError> {
    let owner = Owner::from_auth(&auth, &headers)?;
    let host = state.host(&owner)?;
    Ok(Json(ConnectionsResponse {
        connections: host
            .store
            .list(owner.id, &owner.actor)
            .await?
            .into_iter()
            .map(Into::into)
            .collect(),
    }))
}
#[tracing::instrument(skip_all)]
async fn connect(
    State(state): State<RouteState>,
    auth: Auth,
    headers: HeaderMap,
    Json(mut input): Json<ConnectInput>,
) -> Result<Json<ConnectedResponse>, ApiError> {
    let owner = Owner::from_auth(&auth, &headers)?;
    let host = state.host(&owner)?;
    let creds = ICloudCredentials::for_discovery(
        std::mem::take(&mut input.login),
        SecretString::new(std::mem::take(&mut input.app_password)),
    )?;
    let _slot = host
        .discovery_slots
        .try_acquire()
        .map_err(|_| ApiError::Unavailable)?;
    host.admit_discovery(&owner).await?;
    let discovered = host.transport.discover(&creds).await?;
    let scope = owner.scope(Uuid::now_v7(), 1)?;
    host.store
        .create_verified(&scope, creds.login(), creds.password(), &discovered)
        .await?;
    host.sync.record_discovery(&scope, &discovered).await?;
    Ok(Json(host.connected(&scope).await?))
}
#[tracing::instrument(skip_all)]
async fn reconnect(
    State(state): State<RouteState>,
    Path(id): Path<Uuid>,
    auth: Auth,
    headers: HeaderMap,
    Json(mut input): Json<ReconnectInput>,
) -> Result<Json<ConnectedResponse>, ApiError> {
    let owner = Owner::from_auth(&auth, &headers)?;
    let host = state.host(&owner)?;
    let scope = owner.scope(id, input.generation)?;
    host.ensure(&scope, false).await?;
    let creds = ICloudCredentials::for_discovery(
        std::mem::take(&mut input.login),
        SecretString::new(std::mem::take(&mut input.app_password)),
    )?;
    let _slot = host
        .discovery_slots
        .try_acquire()
        .map_err(|_| ApiError::Unavailable)?;
    host.admit_discovery(&owner).await?;
    let discovered = host.transport.discover(&creds).await?;
    let next = host
        .store
        .reconnect_verified(&scope, creds.login(), creds.password(), &discovered)
        .await?;
    host.sync.record_discovery(&next, &discovered).await?;
    Ok(Json(host.connected(&next).await?))
}
#[tracing::instrument(skip_all)]
async fn disconnect(
    State(state): State<RouteState>,
    Path(id): Path<Uuid>,
    auth: Auth,
    headers: HeaderMap,
    Json(input): Json<GenerationInput>,
) -> Result<Json<GenerationResponse>, ApiError> {
    let owner = Owner::from_auth(&auth, &headers)?;
    let host = state.host(&owner)?;
    let scope = owner.scope(id, input.generation)?;
    host.ensure(&scope, false).await?;
    let next = host.store.disconnect(&scope).await?;
    Ok(Json(GenerationResponse {
        generation: next.generation,
    }))
}
#[tracing::instrument(skip_all)]
async fn discover(
    State(state): State<RouteState>,
    Path(id): Path<Uuid>,
    auth: Auth,
    headers: HeaderMap,
    Json(input): Json<GenerationInput>,
) -> Result<Json<ConnectedResponse>, ApiError> {
    let owner = Owner::from_auth(&auth, &headers)?;
    let host = state.host(&owner)?;
    let scope = owner.scope(id, input.generation)?;
    host.ensure(&scope, true).await?;
    let _slot = host
        .discovery_slots
        .try_acquire()
        .map_err(|_| ApiError::Unavailable)?;
    host.admit_discovery(&owner).await?;
    let creds = host.store.credentials(&scope).await?;
    let discovered = match host.transport.discover(&creds).await {
        Ok(value) => value,
        Err(CalDavError::ReauthRequired) => {
            host.store.require_reauth(&scope).await?;
            return Err(ApiError::Reauth);
        }
        Err(e) => return Err(e.into()),
    };
    host.sync.record_discovery(&scope, &discovered).await?;
    Ok(Json(host.connected(&scope).await?))
}
#[tracing::instrument(skip_all)]
async fn calendars(
    State(state): State<RouteState>,
    Path(id): Path<Uuid>,
    auth: Auth,
    headers: HeaderMap,
    Query(input): Query<GenerationInput>,
) -> Result<Json<CollectionsResponse>, ApiError> {
    let owner = Owner::from_auth(&auth, &headers)?;
    let host = state.host(&owner)?;
    let scope = owner.scope(id, input.generation)?;
    host.ensure(&scope, true).await?;
    Ok(Json(CollectionsResponse {
        calendars: host
            .sync
            .list(&scope)
            .await?
            .into_iter()
            .map(|v| CollectionDto::from_summary(v, host.gate.can_write(owner.id)))
            .collect(),
    }))
}
#[tracing::instrument(skip_all)]
async fn selection(
    State(state): State<RouteState>,
    Path((id, collection)): Path<(Uuid, Uuid)>,
    auth: Auth,
    headers: HeaderMap,
    Json(input): Json<SelectionInput>,
) -> Result<StatusCode, ApiError> {
    let owner = Owner::from_auth(&auth, &headers)?;
    let host = state.host(&owner)?;
    let scope = owner.scope(id, input.generation)?;
    host.sync
        .set_selected(&scope, collection, input.selected)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}
#[tracing::instrument(skip_all)]
async fn sync(
    State(state): State<RouteState>,
    Path((id, collection)): Path<(Uuid, Uuid)>,
    auth: Auth,
    headers: HeaderMap,
    Json(input): Json<SyncInput>,
) -> Result<StatusCode, ApiError> {
    let owner = Owner::from_auth(&auth, &headers)?;
    let host = state.host(&owner)?;
    if input.ends_at <= input.starts_at || input.ends_at - input.starts_at > Duration::days(366) {
        return Err(ApiError::Invalid);
    }
    let scope = owner.scope(id, input.generation)?;
    let lease = host
        .sync
        .claim(&scope, collection, ICloudReadReason::Owner)
        .await?;
    host.sync
        .sync_window(
            &host.store,
            &host.transport,
            lease,
            input.starts_at,
            input.ends_at,
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}
#[tracing::instrument(skip_all)]
async fn events(
    State(state): State<RouteState>,
    Path(id): Path<Uuid>,
    auth: Auth,
    headers: HeaderMap,
    Json(input): Json<EventInput>,
) -> Result<Json<EventsResponse>, ApiError> {
    let owner = Owner::from_auth(&auth, &headers)?;
    let host = state.host(&owner)?;
    let scope = owner.scope(id, input.generation)?;
    let zone = input
        .floating_zone
        .map(|v| v.parse().map_err(|_| ApiError::Invalid))
        .transpose()?;
    let range = ICloudProjectionRange {
        starts_at: input.starts_at,
        ends_at: input.ends_at,
        start_date: input.start_date,
        end_date: input.end_date,
    };
    let page = host.projection.list(&scope, range, zone).await?;
    let calendars = host.sync.list(&scope).await?;
    host.ensure(&scope, true).await?;
    let sync_pending = calendars
        .iter()
        .any(|c| c.selected && c.last_synced_at.is_none());
    let partial_coverage = calendars.iter().any(|c| {
        c.selected
            && (c.reconcile_pending
                || c.coverage_generation != Some(scope.generation)
                || c.coverage_start.is_none_or(|v| v > range.starts_at)
                || c.coverage_end.is_none_or(|v| v < range.ends_at))
    });
    let mut events = Vec::new();
    for resource in page.resources {
        let write_ref = if host.gate.can_write(owner.id) && resource.writable_simple {
            calendars
                .iter()
                .find(|c| {
                    c.id == resource.collection_id && c.selected && (c.can_update || c.can_delete)
                })
                .map(|c| WriteRef {
                    connection_id: scope.connection,
                    generation: scope.generation,
                    resource_id: resource.resource_id,
                    etag: resource.etag.clone(),
                    can_update: c.can_update,
                    can_delete: c.can_delete,
                })
        } else {
            None
        };
        for event in resource.occurrences {
            let local_id = Uuid::new_v5(
                &resource.collection_id,
                format!("{}\0{}\0{}", resource.resource_href, event.uid, event.key).as_bytes(),
            );
            events.push(EventDto {
                collection_id: resource.collection_id,
                id: local_id,
                key: event.key,
                time: event.time,
                title: event.title,
                description: event.description,
                location: event.location,
                status: event.status,
                write_ref: write_ref.clone(),
            });
        }
    }
    Ok(Json(EventsResponse {
        events,
        unreadable_resources: page.unreadable_resources,
        sync_pending,
        partial_coverage,
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct WriteInput {
    generation: i64,
    operation_id: Uuid,
    mutation: MutationInput,
}
#[derive(Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
enum MutationInput {
    Create {
        time: EventTime,
        title: String,
        description: Option<String>,
        location: Option<String>,
    },
    Update {
        resource_id: Uuid,
        etag: String,
        time: Option<EventTime>,
        title: Option<String>,
        description: Option<TextChange>,
        location: Option<TextChange>,
    },
    Delete {
        resource_id: Uuid,
        etag: String,
    },
}
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
enum TextChange {
    Set { value: String },
    Clear,
}
impl TextChange {
    fn into_option(self) -> Option<String> {
        match self {
            Self::Set { value } => Some(value),
            Self::Clear => None,
        }
    }
}
impl MutationInput {
    fn into_write(self) -> Result<ICloudWriteRequest, ApiError> {
        Ok(match self {
            Self::Create {
                time,
                title,
                description,
                location,
            } => ICloudWriteRequest::Create(SimpleICloudEvent {
                time,
                title,
                description,
                location,
            }),
            Self::Update {
                resource_id,
                etag,
                time,
                title,
                description,
                location,
            } => {
                if resource_id.is_nil()
                    || time.is_none()
                        && title.is_none()
                        && description.is_none()
                        && location.is_none()
                {
                    return Err(ApiError::Invalid);
                }
                ICloudWriteRequest::Update {
                    resource_id,
                    etag,
                    patch: SimpleICloudPatch {
                        time,
                        title,
                        description: description.map(TextChange::into_option),
                        location: location.map(TextChange::into_option),
                    },
                }
            }
            Self::Delete { resource_id, etag } => {
                if resource_id.is_nil() {
                    return Err(ApiError::Invalid);
                }
                ICloudWriteRequest::Delete { resource_id, etag }
            }
        })
    }
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WriteResponse {
    operation_id: Uuid,
    status: &'static str,
}
#[tracing::instrument(skip_all)]
async fn write_event(
    State(state): State<RouteState>,
    Path((id, collection)): Path<(Uuid, Uuid)>,
    auth: Auth,
    headers: HeaderMap,
    Json(input): Json<WriteInput>,
) -> Result<Json<WriteResponse>, ApiError> {
    let owner = Owner::from_auth(&auth, &headers)?;
    let host = state.host(&owner)?;
    if !host.gate.can_write(owner.id) {
        return Err(ApiError::WriteDisabled);
    }
    let scope = owner.scope(id, input.generation)?;
    let request = input.mutation.into_write()?;
    let _slot = host
        .write_slots
        .try_acquire()
        .map_err(|_| ApiError::Unavailable)?;
    let status = host
        .writes
        .execute(
            &host.store,
            &host.transport,
            &scope,
            collection,
            input.operation_id,
            &request,
        )
        .await?;
    let status = match status {
        ICloudWriteStatus::Confirmed => "confirmed",
        ICloudWriteStatus::Conflict => "conflict",
        ICloudWriteStatus::Uncertain => "uncertain",
        ICloudWriteStatus::Busy => "busy",
        ICloudWriteStatus::Forbidden => "forbidden",
        ICloudWriteStatus::ReauthRequired => "reauth_required",
    };
    Ok(Json(WriteResponse {
        operation_id: input.operation_id,
        status,
    }))
}

#[cfg(test)]
mod test {
    use super::*;
    #[test]
    fn failures_have_explicit_status_not_empty_success() {
        assert_eq!(
            ApiError::Disabled.into_response().status(),
            StatusCode::NOT_FOUND
        );
        assert_eq!(
            ApiError::Forbidden.into_response().status(),
            StatusCode::FORBIDDEN
        );
        assert_eq!(
            ApiError::Changed.into_response().status(),
            StatusCode::CONFLICT
        );
        assert_eq!(
            ApiError::RateLimited.into_response().status(),
            StatusCode::TOO_MANY_REQUESTS
        );
        assert_eq!(
            ApiError::Reauth.into_response().status(),
            StatusCode::UNPROCESSABLE_ENTITY
        );
        assert_eq!(
            ApiError::Incomplete.into_response().status(),
            StatusCode::BAD_GATEWAY
        );
    }
    #[test]
    fn write_contract_is_personal_and_has_no_raw_provider_href_or_recurrence() {
        let good = r#"{"generation":1,"operationId":"00000000-0000-0000-0000-000000000001","mutation":{"kind":"delete","resourceId":"00000000-0000-0000-0000-000000000002","etag":"\"etag\""}} "#;
        assert!(serde_json::from_str::<WriteInput>(good).is_ok());
        assert!(
            serde_json::from_str::<WriteInput>(
                &good.replace("\"etag\":", "\"href\":\"https://evil.example/\",\"etag\":")
            )
            .is_err()
        );
        assert!(
            serde_json::from_str::<WriteInput>(
                &good.replace("\"generation\":", "\"owner\":\"other\",\"generation\":")
            )
            .is_err()
        );
        assert!(
            serde_json::from_str::<WriteInput>(
                &good.replace("\"etag\":", "\"recurrence\":\"daily\",\"etag\":")
            )
            .is_err()
        );
        assert_eq!(
            ApiError::WriteDisabled.into_response().status(),
            StatusCode::NOT_FOUND
        );
    }
    #[test]
    fn request_contract_cannot_supply_owner_endpoint_or_calendar_write() {
        assert!(
            serde_json::from_str::<ConnectInput>(
                r#"{"login":"a@example.test","appPassword":"synthetic"}"#
            )
            .is_ok()
        );
        assert!(serde_json::from_str::<ConnectInput>(r#"{"login":"a@example.test","appPassword":"synthetic","endpoint":"https://evil.example/"}"#).is_err());
        assert!(
            serde_json::from_str::<ConnectInput>(
                r#"{"login":"a@example.test","appPassword":"synthetic","owner":"other"}"#
            )
            .is_err()
        );
    }
}
