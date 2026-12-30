//! Internal HTTP routes that give an agent running in another service the platform's management service and host
//! decision function.
//!
//! The platform, the tool handlers and the in-flight registry stay in one process; the agent's service reaches
//! them through these routes with `outbound::agent_link::AgentLinkClient`. Every route needs the internal key.
//! Every caller is a program: the request names the acting user and the session, never the caller kind, so an
//! agent cannot consent through this link. A run route asks the host decision function again before the handler
//! runs, so the client's own decision is never the permission.

use std::sync::Arc;

use axum::Router;
use axum::body::Bytes;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use rox_authorization_core::ports::RoxAuthorizationService;
use rox_authorization_inbound::RoxAuthorizationState;
use serde::Serialize;
use serde::de::DeserializeOwned;

pub use crate::agent_link_protocol::{
    INTERNAL_KEY_HEADER, LinkReply, LinkRequest, RunBody, ValidateBody, paths,
};
use crate::domain::agent_tools::{
    ApplyRequest, Caller, DeleteDataRequest, ExtensionManagement, HealthQuery, HostToolDecision,
    ListQuery, ManagementError, PackageToolCall, PackageToolFacts, PlanRequest, ReadQuery,
    RevokeRequest, SearchQuery, SurfacesQuery, ToolDecision,
};
use crate::domain::models::ErrorCode;

#[derive(Clone)]
struct LinkState {
    management: Arc<dyn ExtensionManagement>,
    decision: Arc<dyn HostToolDecision>,
    key: Arc<[u8]>,
}

/// Constant-time comparison, so the key is not guessed byte by byte.
fn same_key(given: &[u8], expected: &[u8]) -> bool {
    given.len() == expected.len()
        && given
            .iter()
            .zip(expected)
            .fold(0_u8, |diff, (a, b)| diff | (a ^ b))
            == 0
}

impl LinkState {
    /// The program caller and input of an admitted request, or the response that refuses it.
    #[allow(clippy::result_large_err)]
    fn admit<T: DeserializeOwned>(
        &self,
        headers: &HeaderMap,
        body: &Bytes,
    ) -> Result<(Caller, T), Response> {
        let given = headers
            .get(INTERNAL_KEY_HEADER)
            .map(|value| value.as_bytes())
            .unwrap_or_default();
        if self.key.is_empty() || !same_key(given, &self.key) {
            return Err(StatusCode::UNAUTHORIZED.into_response());
        }
        let request: LinkRequest<T> =
            serde_json::from_slice(body).map_err(|_| StatusCode::BAD_REQUEST.into_response())?;
        Ok((
            Caller::program(request.user_id, request.session_id),
            request.body,
        ))
    }
}

fn reply<T: Serialize>(reply: impl Into<LinkReply<T>>) -> Response {
    match serde_json::to_vec(&reply.into()) {
        Ok(bytes) => (
            StatusCode::OK,
            [(axum::http::header::CONTENT_TYPE, "application/json")],
            bytes,
        )
            .into_response(),
        Err(_) => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    }
}

fn foreign() -> ManagementError {
    ManagementError::new(
        ErrorCode::Forbidden,
        "This extension tool belongs to another account.",
    )
}

macro_rules! management_route {
    ($name:ident, $input:ty, $method:ident) => {
        async fn $name(
            State(state): State<LinkState>,
            headers: HeaderMap,
            body: Bytes,
        ) -> Response {
            match state.admit::<$input>(&headers, &body) {
                Ok((caller, input)) => reply(state.management.$method(&caller, input).await),
                Err(refused) => refused,
            }
        }
    };
}

management_route!(search, SearchQuery, search);
management_route!(read, ReadQuery, read);
management_route!(list, ListQuery, list);
management_route!(health, HealthQuery, health);
management_route!(surfaces, SurfacesQuery, surfaces);
management_route!(plan, PlanRequest, plan);
management_route!(apply, ApplyRequest, apply);
management_route!(revoke, RevokeRequest, revoke);
management_route!(delete_data, DeleteDataRequest, delete_data);
management_route!(set_safe_mode, bool, set_safe_mode);

async fn package_tools(
    State(state): State<LinkState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    match state.admit::<()>(&headers, &body) {
        Ok((caller, ())) => reply(state.management.package_tools(&caller).await),
        Err(refused) => refused,
    }
}

async fn package_agent_context(
    State(state): State<LinkState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    match state.admit::<()>(&headers, &body) {
        Ok((caller, ())) => reply(state.management.package_agent_context(&caller).await),
        Err(refused) => refused,
    }
}

async fn validate_tool_input(
    State(state): State<LinkState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    match state.admit::<ValidateBody>(&headers, &body) {
        Ok((caller, input)) if input.registration.user_id == caller.user_id => reply(
            state
                .management
                .validate_tool_input(&input.registration, &input.input)
                .await,
        ),
        Ok(_) => reply::<()>(Err(foreign())),
        Err(refused) => refused,
    }
}

async fn run_package_tool(
    State(state): State<LinkState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let (caller, input) = match state.admit::<RunBody>(&headers, &body) {
        Ok(admitted) => admitted,
        Err(refused) => return refused,
    };
    let registration = &input.registration;
    if registration.user_id != caller.user_id {
        return reply::<()>(Err(foreign()));
    }
    // The decision is taken here again; a hold was settled by the person before the client asked to run.
    let facts = PackageToolFacts {
        session_id: caller.session_id,
        user_id: caller.user_id.clone(),
        profile_id: registration.profile_id,
        install_id: registration.install_id,
        contribution_id: registration.contribution_id.clone(),
        generation: registration.generation,
        authority_epoch: registration.authority_epoch,
        requires: registration.requires.clone(),
        class: registration.hint.into(),
        tool_call_id: input.call_id,
    };
    if let ToolDecision::Refuse { code } = state.decision.decide(&facts).await {
        return reply::<()>(Err(ManagementError::new(
            code,
            "The extension service refused this call. Do not retry it unchanged.",
        )));
    }
    reply(
        state
            .management
            .run_package_tool(
                &caller,
                PackageToolCall {
                    registration,
                    call_id: input.call_id,
                    input: &input.input,
                },
            )
            .await,
    )
}

async fn decide(State(state): State<LinkState>, headers: HeaderMap, body: Bytes) -> Response {
    match state.admit::<PackageToolFacts>(&headers, &body) {
        Ok((caller, facts)) if facts.user_id == caller.user_id => {
            reply::<ToolDecision>(Ok(state.decision.decide(&facts).await))
        }
        Ok(_) => reply::<ToolDecision>(Err(foreign())),
        Err(refused) => refused,
    }
}

/// Mount the agent routes with the service's internal guard before any handler or body
/// extraction. The per-request key check remains in place as a second boundary.
pub fn mount_agent_link<Svc>(routes: Router, authorization: RoxAuthorizationState<Svc>) -> Router
where
    Svc: RoxAuthorizationService,
{
    Router::new().nest(
        "/internal/extensions/agent",
        routes.layer(rox_authorization_inbound::require_internal(authorization)),
    )
}

/// The link routes over `management` and `decision`, for use with [`mount_agent_link`].
/// An empty `internal_key` refuses every request.
pub fn agent_link_router(
    management: Arc<dyn ExtensionManagement>,
    decision: Arc<dyn HostToolDecision>,
    internal_key: &str,
) -> Router {
    Router::new()
        .route(paths::SEARCH, post(search))
        .route(paths::READ, post(read))
        .route(paths::LIST, post(list))
        .route(paths::HEALTH, post(health))
        .route(paths::SURFACES, post(surfaces))
        .route(paths::PLAN, post(plan))
        .route(paths::APPLY, post(apply))
        .route(paths::REVOKE, post(revoke))
        .route(paths::DELETE_DATA, post(delete_data))
        .route(paths::SET_SAFE_MODE, post(set_safe_mode))
        .route(paths::PACKAGE_TOOLS, post(package_tools))
        .route(paths::PACKAGE_AGENT_CONTEXT, post(package_agent_context))
        .route(paths::VALIDATE_TOOL_INPUT, post(validate_tool_input))
        .route(paths::RUN_PACKAGE_TOOL, post(run_package_tool))
        .route(paths::DECIDE, post(decide))
        .with_state(LinkState {
            management,
            decision,
            key: Arc::from(internal_key.as_bytes()),
        })
}
