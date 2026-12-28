//! Pure state machine that signs an ACP agent in when it asks for it.
//!
//! An agent may refuse to open a session with `auth_required` until the client
//! calls `authenticate` with one of the methods its `initialize` answer
//! advertised (<https://agentclientprotocol.com/protocol/v1/authentication>).
//! The agent's own login runs on the machine the agent is on, often in a
//! browser there, so roxd answers the refusal itself: it holds it, calls
//! `authenticate`, and sends the refused request again. Rox sees only the
//! final answer, and an agent that needs no sign-in is never asked.

use std::collections::{HashMap, HashSet};

use agent_client_protocol::schema::v1::{
    AuthMethodId, AuthenticateRequest, InitializeRequest, LoadSessionRequest, NewSessionRequest,
    RequestId, Response as RpcResponse, ResumeSessionRequest,
};
use agent_client_protocol::{ErrorCode, JsonRpcMessage as _, RawJsonRpcMessage};
use serde_json::Value;

#[cfg(test)]
mod test;

/// Prefix of the ids of roxd's own `authenticate` requests, which Rox never
/// sent and so must never see answered.
const REQUEST_ID_PREFIX: &str = "roxd-authenticate-";

/// Frames to deliver after a step, in order.
#[derive(Debug, Default)]
pub struct Deliver {
    /// Frames for Rox's runtime gateway.
    pub to_service: Vec<RawJsonRpcMessage>,
    /// Frames for the agent.
    pub to_agent: Vec<RawJsonRpcMessage>,
}

impl Deliver {
    fn to_service(frame: RawJsonRpcMessage) -> Self {
        Self {
            to_service: vec![frame],
            to_agent: Vec::new(),
        }
    }
}

/// A request that opens a session, kept until the agent answers it.
#[derive(Debug)]
struct Opening {
    request: RawJsonRpcMessage,
    /// Whether it was already sent again after a sign-in. A second refusal is
    /// the agent's last word.
    retried: bool,
}

/// An opening the agent refused, held while it signs in.
#[derive(Debug)]
struct Held {
    request: RawJsonRpcMessage,
    refusal: RawJsonRpcMessage,
}

/// The `authenticate` request the agent has not answered yet.
#[derive(Debug)]
struct Waiting {
    id: RequestId,
    held: Vec<Held>,
}

/// Follows one agent connection's session openings and signs the agent in.
#[derive(Debug, Default)]
pub struct SignIn {
    initializing: HashSet<RequestId>,
    /// The method to sign in with, from the `initialize` answer.
    method: Option<AuthMethodId>,
    opening: HashMap<RequestId, Opening>,
    waiting: Option<Waiting>,
    /// Whether the last sign-in the agent answered succeeded.
    signed_in: bool,
    requests: u64,
}

impl SignIn {
    /// Observe a frame about to be sent to the agent.
    pub fn outbound(&mut self, frame: &RawJsonRpcMessage) {
        let RawJsonRpcMessage::Request(request) = frame else {
            return;
        };
        if InitializeRequest::matches_method(&request.method) {
            self.initializing.insert(request.id.clone());
        } else if opens_session(&request.method) {
            self.opening.insert(
                request.id.clone(),
                Opening {
                    request: frame.clone(),
                    retried: false,
                },
            );
        }
    }

    /// Take one frame the agent wrote and say what to deliver for it.
    pub fn inbound(&mut self, frame: RawJsonRpcMessage) -> Deliver {
        let RawJsonRpcMessage::Response(response) = &frame else {
            return Deliver::to_service(frame);
        };
        let (RpcResponse::Result { id, .. } | RpcResponse::Error { id, .. }) = response;
        if is_own_request(id) {
            return self.authenticated(response);
        }
        if self.initializing.remove(id) {
            if let RpcResponse::Result { result, .. } = response {
                self.method = sign_in_method(result);
            }
            return Deliver::to_service(frame);
        }
        let Some(opening) = self.opening.remove(id) else {
            return Deliver::to_service(frame);
        };
        let RpcResponse::Error { error, .. } = response else {
            return Deliver::to_service(frame);
        };
        if error.code != ErrorCode::AuthRequired || opening.retried {
            return Deliver::to_service(frame);
        }
        let Some(method) = self.method.clone() else {
            return Deliver::to_service(frame);
        };
        let held = Held {
            request: opening.request,
            refusal: frame,
        };
        // One login serves the whole connection.
        if let Some(waiting) = &mut self.waiting {
            waiting.held.push(held);
            return Deliver::default();
        }
        let id = RequestId::Str(format!("{REQUEST_ID_PREFIX}{}", self.requests));
        self.requests += 1;
        let Ok(authenticate) = authenticate_request(&method, id.clone()) else {
            return Deliver::to_service(held.refusal);
        };
        self.waiting = Some(Waiting {
            id,
            held: vec![held],
        });
        Deliver {
            to_service: Vec::new(),
            to_agent: vec![authenticate],
        }
    }

    /// Whether the agent is signing in now.
    #[must_use]
    pub fn is_waiting(&self) -> bool {
        self.waiting.is_some()
    }

    /// Whether the last sign-in the agent answered succeeded.
    #[must_use]
    pub fn is_signed_in(&self) -> bool {
        self.signed_in
    }

    /// Whether a refusal is held until the agent has signed in.
    #[must_use]
    pub fn is_holding(&self) -> bool {
        self.waiting
            .as_ref()
            .is_some_and(|waiting| !waiting.held.is_empty())
    }

    /// Return the held refusals while the sign-in goes on, because Rox stops
    /// waiting for a session before a person may be done logging in. A later
    /// refusal joins the same sign-in instead of starting another.
    pub fn release(&mut self) -> Vec<RawJsonRpcMessage> {
        self.waiting
            .as_mut()
            .map(|waiting| waiting.held.drain(..).map(|held| held.refusal).collect())
            .unwrap_or_default()
    }

    /// Stop waiting for the sign-in and return the refusals it held. An answer
    /// that still arrives is dropped; the next refusal asks again.
    pub fn give_up(&mut self) -> Vec<RawJsonRpcMessage> {
        self.waiting
            .take()
            .map(|waiting| waiting.held.into_iter().map(|held| held.refusal).collect())
            .unwrap_or_default()
    }

    fn authenticated(&mut self, response: &RpcResponse<Value>) -> Deliver {
        let (RpcResponse::Result { id, .. } | RpcResponse::Error { id, .. }) = response;
        // An answer to a sign-in that was given up on.
        if self
            .waiting
            .as_ref()
            .is_none_or(|waiting| waiting.id != *id)
        {
            return Deliver::default();
        }
        self.signed_in = matches!(response, RpcResponse::Result { .. });
        if !self.signed_in {
            return Deliver {
                to_service: self.give_up(),
                to_agent: Vec::new(),
            };
        }
        let held = self.waiting.take().map(|waiting| waiting.held);
        let mut deliver = Deliver::default();
        for Held { request, .. } in held.unwrap_or_default() {
            if let RawJsonRpcMessage::Request(rpc) = &request {
                self.opening.insert(
                    rpc.id.clone(),
                    Opening {
                        request: request.clone(),
                        retried: true,
                    },
                );
            }
            deliver.to_agent.push(request);
        }
        deliver
    }
}

/// The method id to call `authenticate` with, from an `initialize` result: the
/// first one the agent handles itself. A method with no `type` is such a one.
/// The other types need the client's help (a terminal, an API key), and a
/// `terminal` one must never be passed to `authenticate`.
#[must_use]
pub fn sign_in_method(initialize: &Value) -> Option<AuthMethodId> {
    initialize
        .get("authMethods")?
        .as_array()?
        .iter()
        .find(|method| {
            method
                .get("type")
                .is_none_or(|kind| kind.is_null() || kind == "agent")
        })?
        .get("id")?
        .as_str()
        .map(AuthMethodId::new)
}

fn authenticate_request(
    method: &AuthMethodId,
    id: RequestId,
) -> Result<RawJsonRpcMessage, agent_client_protocol::Error> {
    let (method, params) = AuthenticateRequest::new(method.clone())
        .to_untyped_message()?
        .into_parts();
    RawJsonRpcMessage::request(method, params, id)
}

fn opens_session(method: &str) -> bool {
    NewSessionRequest::matches_method(method)
        || LoadSessionRequest::matches_method(method)
        || ResumeSessionRequest::matches_method(method)
}

fn is_own_request(id: &RequestId) -> bool {
    matches!(id, RequestId::Str(id) if id.starts_with(REQUEST_ID_PREFIX))
}
