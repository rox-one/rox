//! Signs a new device in from one that already is, without moving a passkey.
//!
//! Two ways lead to the same question on the signed-in device:
//! - it shows a QR code ([`create_link`]) and the new device claims it
//!   ([`claim_link`]);
//! - the new device proves the mailbox with an emailed code and, instead of a
//!   passkey, asks here ([`ask_by_email_code`]).
//!
//! The person compares the number both devices show and answers ([`approve`],
//! [`decline`]). The new device polls [`complete`], which signs it in once.
//! Neither the QR code nor the emailed code is enough alone. An approval is
//! not a passkey step-up: nothing here records one.

use axum::{
    Json,
    extract::{Path, State},
    http::{HeaderMap, StatusCode, header::USER_AGENT},
    response::{IntoResponse, Response},
};
use chrono::{DateTime, Duration, Utc};
use entity_kind::EntityType;
use rand::RngExt;
use rox_authorization_inbound::{OptionalMacroAuthorizationExtractor, UserOnly, is_in_person};
use sha2::{Digest, Sha256};
use shared_types::response::{ErrorResponse, UserTokensResponse};
use tower_cookies::Cookies;
use tracing::{Instrument, field::Empty};
use uuid::Uuid;

use crate::{
    api::{
        account_cabinet::shown_names,
        context::{ApiContext, AuthorizationService},
        login::passkey::{note_signin, registration_session_token},
        new_session::{ensure_may_sign_in, set_session_cookies, start_session},
        utils::{clear_registration_session_cookie, device_name, generate_session_code},
    },
    outbound::device_sign_in::{
        Decision, DeviceSignInRequests, NewDevice, Owner, RequestKind, SecretHash, Taken,
        WaitingRequest,
    },
    service::{
        owner_reporting::{SIGNIN_SUCCESS, SOURCE_DEVICE_APPROVAL},
        webauthn::{
            ChallengeCeremony, HeldRegistrationSession, RegistrationSessionStore,
            resolve_or_ensure_account_id_for_email,
        },
    },
};

#[cfg(test)]
mod test;

/// How long a QR code can be claimed. The page draws a new one after that.
const LINK_LIFETIME: Duration = Duration::minutes(5);
/// How long the person has to answer once the code is claimed.
const ANSWER_LIFETIME: Duration = Duration::minutes(5);
/// A longer `User-Agent` is cut: it is only shown as a device's name.
const USER_AGENT_LIMIT: usize = 400;
/// The websocket message that tells the person's open apps to look again. It
/// carries nothing: the request itself is read with the person's session.
const REALTIME_MESSAGE: &str = "device_sign_in_changed";
/// The device holds no emailed code that still counts.
const CODE_NEEDED: &str = "enter the emailed code again";

#[derive(serde::Serialize, utoipa::ToSchema)]
pub(in crate::api) struct DeviceLink {
    /// The request the new device will make by claiming the code.
    request_id: Uuid,
    /// One-time code for the QR code.
    code: String,
    expires_at: DateTime<Utc>,
}

#[derive(serde::Deserialize, utoipa::ToSchema)]
pub(in crate::api) struct DeviceLinkCode {
    /// The code read from the QR code.
    code: String,
}

/// Whom a QR code signs in, so nobody joins a stranger's account unaware.
#[derive(serde::Serialize, utoipa::ToSchema)]
pub(in crate::api) struct DeviceLinkOwner {
    handle: Option<String>,
    display_name: String,
}

#[derive(serde::Serialize, utoipa::ToSchema)]
pub(in crate::api) struct ClaimedDeviceLink {
    /// Only this device knows it; [`complete`] asks for it.
    secret: String,
    /// The number both devices show.
    match_code: String,
    expires_at: DateTime<Utc>,
}

#[derive(serde::Serialize, utoipa::ToSchema)]
pub(in crate::api) struct EmailCodeDeviceRequest {
    /// The number both devices show.
    match_code: String,
    expires_at: DateTime<Utc>,
}

#[derive(serde::Serialize, utoipa::ToSchema)]
pub(in crate::api) struct DeviceRequest {
    id: Uuid,
    /// The number both devices show.
    match_code: String,
    /// The new device's `User-Agent`, as it sent it.
    user_agent: Option<String>,
    created_at: DateTime<Utc>,
    expires_at: DateTime<Utc>,
}

#[derive(serde::Serialize, utoipa::ToSchema)]
pub(in crate::api) struct DeviceRequests {
    requests: Vec<DeviceRequest>,
}

#[derive(serde::Deserialize, utoipa::ToSchema)]
pub(in crate::api) struct CompleteDeviceSignInRequest {
    /// The secret from the claimed QR code. A device that used an emailed
    /// code leaves it out: its registration session cookie names it.
    secret: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub(in crate::api) enum DeviceSignInStatus {
    /// The person has not answered yet.
    Waiting,
    /// This answer set the session's cookies.
    SignedIn,
    Declined,
    /// The request is unknown, expired or already used.
    Expired,
}

#[derive(serde::Serialize, utoipa::ToSchema)]
pub(in crate::api) struct DeviceSignInState {
    status: DeviceSignInStatus,
}

fn refusal(status: StatusCode, message: &'static str) -> Response {
    let message = message.into();
    (status, Json(ErrorResponse { message })).into_response()
}

fn storage_failed(error: impl std::fmt::Debug) -> Response {
    tracing::error!(error = ?error, "device sign-in storage failed");
    refusal(
        StatusCode::INTERNAL_SERVER_ERROR,
        "unable to read device sign-in",
    )
}

fn hash(secret: &str) -> SecretHash {
    Sha256::digest(secret).into()
}

/// Four digits: enough to tell two requests apart. It protects nothing alone.
fn match_code() -> String {
    rand::rng().random_range(1000..10_000).to_string()
}

fn user_agent(headers: &HeaderMap) -> Option<String> {
    let text = headers.get(USER_AGENT)?.to_str().ok()?.trim();
    (!text.is_empty()).then(|| text.chars().take(USER_AGENT_LIMIT).collect())
}

type Caller = OptionalMacroAuthorizationExtractor<AuthorizationService, UserOnly>;

/// The account of the person at a signed-in device. A program, an agent or an
/// API token would otherwise turn its limited access into a full session.
async fn person(ctx: &ApiContext, caller: Caller, headers: &HeaderMap) -> Result<Owner, Response> {
    let Some(user) = caller.authorization else {
        return Err(refusal(StatusCode::UNAUTHORIZED, "sign in first"));
    };
    if !is_in_person(&user, headers) {
        return Err(refusal(
            StatusCode::FORBIDDEN,
            "only you can sign a device in, not a program",
        ));
    }
    let address = rox_db_client::user::get::sign_in_address(&ctx.db, user.rox_user_id.as_ref())
        .await
        .map_err(storage_failed)?;
    let account_id = resolve_or_ensure_account_id_for_email(&ctx.db, &address)
        .await
        .map_err(storage_failed)?
        .ok_or_else(|| refusal(StatusCode::NOT_FOUND, "account not found"))?;
    Ok(Owner {
        account_id,
        user_id: user.rox_user_id.as_ref().to_owned(),
    })
}

async fn email_of(ctx: &ApiContext, owner: &Owner) -> Result<String, Response> {
    rox_db_client::user::get::sign_in_address(&ctx.db, &owner.user_id)
        .await
        .map_err(storage_failed)
}

/// Tells the person's open apps that a request came or went. They also look
/// on their own, so a lost message only delays the question.
fn tell_open_apps(ctx: &ApiContext, owner: &Owner) {
    let gateway = ctx.connection_gateway.clone();
    let user_id = owner.user_id.clone();
    tokio::spawn(
        async move {
            let sent = gateway
                .send_message(
                    EntityType::User.with_entity_str(&user_id),
                    REALTIME_MESSAGE.to_owned(),
                    serde_json::json!({}),
                )
                .await;
            if sent.is_err() {
                // The error can quote the user id, which is an email address.
                tracing::warn!("unable to tell open apps about a device sign-in");
            }
        }
        .in_current_span(),
    );
}

/// Creates the one-time code a signed-in device shows as a QR code.
#[utoipa::path(
    post,
    operation_id = "create_device_link",
    path = "/session/device/link",
    responses(
        (status = 200, body = DeviceLink),
        (status = 401, body = ErrorResponse),
        (status = 403, body = ErrorResponse),
        (status = 404, body = ErrorResponse),
        (status = 409, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(name = "auth.device_sign_in.create_link", skip_all, fields(request_id = Empty))]
pub(in crate::api) async fn create_link(
    State(ctx): State<ApiContext>,
    caller: Caller,
    headers: HeaderMap,
) -> Result<Json<DeviceLink>, Response> {
    let owner = person(&ctx, caller, &headers).await?;
    let provider = ctx
        .auth_client
        .lookup_identity_provider(&email_of(&ctx, &owner).await?)
        .await
        .map_err(|_| {
            tracing::error!("unable to look up identity providers");
            refusal(
                StatusCode::BAD_GATEWAY,
                "unable to look up identity providers",
            )
        })?;
    if provider.is_some() {
        // The organization decides how its people sign in.
        return Err(refusal(StatusCode::CONFLICT, "sso_required"));
    }

    let code = generate_session_code();
    let (request_id, expires_at) = DeviceSignInRequests::new(ctx.db.clone())
        .offer_link(&owner, &hash(&code), LINK_LIFETIME)
        .await
        .map_err(storage_failed)?;
    tracing::Span::current().record("request_id", tracing::field::display(request_id));
    Ok(Json(DeviceLink {
        request_id,
        code,
        expires_at,
    }))
}

const LINK_GONE: &str = "the code is not valid any more";

/// Names the account a scanned code belongs to, before the person joins it.
#[utoipa::path(
    post,
    operation_id = "read_device_link",
    path = "/session/device/link/owner",
    request_body = DeviceLinkCode,
    responses(
        (status = 200, body = DeviceLinkOwner),
        (status = 410, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(name = "auth.device_sign_in.read_link", skip_all)]
pub(in crate::api) async fn read_link(
    State(ctx): State<ApiContext>,
    Json(request): Json<DeviceLinkCode>,
) -> Result<Json<DeviceLinkOwner>, Response> {
    let owner = DeviceSignInRequests::new(ctx.db.clone())
        .link_owner(&hash(&request.code))
        .await
        .map_err(storage_failed)?
        .ok_or_else(|| refusal(StatusCode::GONE, LINK_GONE))?;
    let names = shown_names(&ctx.db, owner.account_id, &owner.user_id)
        .await
        .map_err(|_| storage_failed("shown names"))?;
    Ok(Json(DeviceLinkOwner {
        handle: names.handle,
        display_name: names.display_name,
    }))
}

/// Spends a scanned code and asks the signed-in device about this one.
#[utoipa::path(
    post,
    operation_id = "claim_device_link",
    path = "/session/device/link/claim",
    request_body = DeviceLinkCode,
    responses(
        (status = 200, body = ClaimedDeviceLink),
        (status = 410, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(name = "auth.device_sign_in.claim_link", skip_all)]
pub(in crate::api) async fn claim_link(
    State(ctx): State<ApiContext>,
    headers: HeaderMap,
    Json(request): Json<DeviceLinkCode>,
) -> Result<Json<ClaimedDeviceLink>, Response> {
    let secret = generate_session_code();
    let device = NewDevice {
        secret_hash: hash(&secret),
        match_code: match_code(),
        user_agent: user_agent(&headers),
        expires_at: Utc::now() + ANSWER_LIFETIME,
    };
    let owner = DeviceSignInRequests::new(ctx.db.clone())
        .claim_link(&hash(&request.code), &device)
        .await
        .map_err(storage_failed)?
        .ok_or_else(|| refusal(StatusCode::GONE, LINK_GONE))?;
    tell_open_apps(&ctx, &owner);
    Ok(Json(ClaimedDeviceLink {
        secret,
        match_code: device.match_code,
        expires_at: device.expires_at,
    }))
}

/// The session held for a device whose emailed code was right and whose
/// account asks for a passkey as well.
async fn held_session(token: &str) -> Result<HeldRegistrationSession, Response> {
    let held = RegistrationSessionStore::global()
        .validate_async(token)
        .await
        .map_err(storage_failed)?;
    held.filter(|held| held.required_ceremony == ChallengeCeremony::Assert)
        .ok_or_else(|| refusal(StatusCode::UNAUTHORIZED, CODE_NEEDED))
}

/// Asks the person's signed-in devices to let this one in, in place of the
/// passkey. Needs the session the emailed code earned. Asking again answers
/// the same number.
#[utoipa::path(
    post,
    operation_id = "ask_device_sign_in",
    path = "/session/device/email_code",
    responses(
        (status = 200, body = EmailCodeDeviceRequest),
        (status = 401, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(name = "auth.device_sign_in.ask_by_email_code", skip_all)]
pub(in crate::api) async fn ask_by_email_code(
    State(ctx): State<ApiContext>,
    cookies: Cookies,
    headers: HeaderMap,
) -> Result<Json<EmailCodeDeviceRequest>, Response> {
    let expired = || refusal(StatusCode::UNAUTHORIZED, CODE_NEEDED);
    let token = registration_session_token(&cookies).ok_or_else(expired)?;
    let held = held_session(&token).await?;
    let account_id = held.account_id.ok_or_else(expired)?;
    let user_id = rox_db_client::user::get::user_id_by_address(&ctx.db, &held.email)
        .await
        .map_err(storage_failed)?
        .ok_or_else(expired)?;
    let owner = Owner {
        account_id,
        user_id,
    };
    let device = NewDevice {
        secret_hash: hash(&token),
        match_code: match_code(),
        user_agent: user_agent(&headers),
        expires_at: held.expires_at,
    };
    let (match_code, made) = DeviceSignInRequests::new(ctx.db.clone())
        .ask_by_email_code(&owner, &device)
        .await
        .map_err(storage_failed)?;
    if made {
        tell_open_apps(&ctx, &owner);
    }
    Ok(Json(EmailCodeDeviceRequest {
        match_code,
        expires_at: device.expires_at,
    }))
}

/// Ends the request made with a registration session: its device signed in with
/// a passkey, or starts over with a new code. The question then leaves the
/// signed-in devices. A failure only leaves it there until it expires.
pub(in crate::api) async fn withdraw_email_code_request(ctx: &ApiContext, token: &str) {
    match DeviceSignInRequests::new(ctx.db.clone())
        .withdraw(&hash(token))
        .await
    {
        Ok(Some(owner)) => tell_open_apps(ctx, &owner),
        Ok(None) => {}
        Err(error) => tracing::error!(?error, "unable to withdraw a device sign-in"),
    }
}

/// The new devices that wait for the caller's answer.
#[utoipa::path(
    get,
    operation_id = "list_device_sign_ins",
    path = "/session/device/requests",
    responses(
        (status = 200, body = DeviceRequests),
        (status = 401, body = ErrorResponse),
        (status = 403, body = ErrorResponse),
        (status = 404, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(name = "auth.device_sign_in.list", skip_all, fields(waiting = Empty))]
pub(in crate::api) async fn list(
    State(ctx): State<ApiContext>,
    caller: Caller,
    headers: HeaderMap,
) -> Result<Json<DeviceRequests>, Response> {
    let owner = person(&ctx, caller, &headers).await?;
    let waiting = DeviceSignInRequests::new(ctx.db.clone())
        .waiting(owner.account_id)
        .await
        .map_err(storage_failed)?;
    tracing::Span::current().record("waiting", waiting.len());
    let requests = waiting.into_iter().map(DeviceRequest::from).collect();
    Ok(Json(DeviceRequests { requests }))
}

impl From<WaitingRequest> for DeviceRequest {
    fn from(request: WaitingRequest) -> Self {
        Self {
            id: request.id,
            match_code: request.match_code,
            user_agent: request.user_agent,
            created_at: request.created_at,
            expires_at: request.expires_at,
        }
    }
}

async fn answer(
    ctx: &ApiContext,
    caller: Caller,
    headers: &HeaderMap,
    id: Uuid,
    decision: Decision,
) -> Result<StatusCode, Response> {
    let owner = person(ctx, caller, headers).await?;
    let answered = DeviceSignInRequests::new(ctx.db.clone())
        .decide(owner.account_id, id, decision)
        .await
        .map_err(storage_failed)?;
    if !answered {
        return Err(refusal(
            StatusCode::NOT_FOUND,
            "this device is not waiting any more",
        ));
    }
    tell_open_apps(ctx, &owner);
    Ok(StatusCode::NO_CONTENT)
}

/// Lets a waiting device in. The device collects its session with [`complete`].
#[utoipa::path(
    post,
    operation_id = "approve_device_sign_in",
    path = "/session/device/requests/{id}/approve",
    params(("id" = Uuid, Path, description = "The waiting request")),
    responses(
        (status = 204),
        (status = 401, body = ErrorResponse),
        (status = 403, body = ErrorResponse),
        (status = 404, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(name = "auth.device_sign_in.approve", skip_all, fields(request_id = %id))]
pub(in crate::api) async fn approve(
    State(ctx): State<ApiContext>,
    caller: Caller,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, Response> {
    answer(&ctx, caller, &headers, id, Decision::Approve).await
}

/// Refuses a waiting device.
#[utoipa::path(
    post,
    operation_id = "decline_device_sign_in",
    path = "/session/device/requests/{id}/decline",
    params(("id" = Uuid, Path, description = "The waiting request")),
    responses(
        (status = 204),
        (status = 401, body = ErrorResponse),
        (status = 403, body = ErrorResponse),
        (status = 404, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(name = "auth.device_sign_in.decline", skip_all, fields(request_id = %id))]
pub(in crate::api) async fn decline(
    State(ctx): State<ApiContext>,
    caller: Caller,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, Response> {
    answer(&ctx, caller, &headers, id, Decision::Decline).await
}

/// The new device asks whether it was let in; the first ask after the
/// approval sets its session.
#[utoipa::path(
    post,
    operation_id = "complete_device_sign_in",
    path = "/session/device/complete",
    request_body = CompleteDeviceSignInRequest,
    responses(
        (status = 200, body = DeviceSignInState),
        (status = 401, body = ErrorResponse),
        (status = 403, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
        (status = 502, body = ErrorResponse),
    )
)]
#[tracing::instrument(name = "auth.device_sign_in.complete", skip_all, fields(outcome = Empty))]
pub(in crate::api) async fn complete(
    State(ctx): State<ApiContext>,
    cookies: Cookies,
    headers: HeaderMap,
    Json(request): Json<CompleteDeviceSignInRequest>,
) -> Result<Json<DeviceSignInState>, Response> {
    let token = registration_session_token(&cookies);
    let Some(secret) = request.secret.as_deref().or(token.as_deref()) else {
        return Err(refusal(StatusCode::UNAUTHORIZED, CODE_NEEDED));
    };
    let requests = DeviceSignInRequests::new(ctx.db.clone());
    let taken = requests.take(&hash(secret)).await.map_err(storage_failed)?;

    let span = tracing::Span::current();
    let status = match taken {
        Taken::Waiting => DeviceSignInStatus::Waiting,
        Taken::Declined => DeviceSignInStatus::Declined,
        Taken::Gone => DeviceSignInStatus::Expired,
        Taken::Approved { kind, owner } => {
            let made = match kind {
                RequestKind::Link => start_session(
                    &ctx.db,
                    &ctx.auth_client,
                    &email_of(&ctx, &owner).await?,
                    device_name(&headers),
                )
                .await
                .map_err(IntoResponse::into_response),
                RequestKind::EmailCode => release_held_session(&ctx, secret).await,
            };
            let tokens = match made {
                Ok(tokens) => tokens,
                Err(refused) => {
                    if refused.status().is_server_error() {
                        // The person already said yes: the next ask tries again.
                        requests
                            .give_back(&hash(secret))
                            .await
                            .map_err(storage_failed)?;
                    }
                    return Err(refused);
                }
            };
            // An older emailed code may have left one; it would stand in the
            // way of adding a passkey to this session.
            cookies.add(clear_registration_session_cookie());
            set_session_cookies(&cookies, &tokens);
            note_signin(
                &ctx.db,
                SOURCE_DEVICE_APPROVAL,
                SIGNIN_SUCCESS,
                Some(owner.account_id),
                None,
            );
            tell_open_apps(&ctx, &owner);
            DeviceSignInStatus::SignedIn
        }
    };
    span.record("outcome", tracing::field::debug(status));
    Ok(Json(DeviceSignInState { status }))
}

/// The session the emailed code earned, unless the account was closed or its
/// address blocked while the person was deciding.
async fn release_held_session(
    ctx: &ApiContext,
    token: &str,
) -> Result<UserTokensResponse, Response> {
    let held = held_session(token).await?;
    ensure_may_sign_in(&ctx.db, &held.email)
        .await
        .map_err(IntoResponse::into_response)?;
    let held = RegistrationSessionStore::global()
        .consume_async(
            token,
            &held.email,
            Some(held.attempt_id),
            ChallengeCeremony::Assert,
        )
        .await
        .map_err(storage_failed)?;
    Ok(UserTokensResponse {
        access_token: held.access_token,
        refresh_token: held.refresh_token,
    })
}
