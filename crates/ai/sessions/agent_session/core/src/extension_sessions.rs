//! Sessions an extension starts for a person.
//!
//! The service that runs the extension's calls checks what the extension may do. The harness
//! opens the session as it opens the person's own, so the agent keeps its model, instructions
//! and tools, and the person's plan pays for it.

use std::{future::Future, pin::Pin};

use rox_user_id::user_id::RoxUserIdStr;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// One session to open for a person.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OpenExtensionSession {
    /// Id to open the session under. The same start always sends the same id, so a repeat is
    /// refused with [`ExtensionSessionError::IdTaken`] instead of running the work twice.
    pub session_id: Uuid,
    /// The person the extension acts for, who owns the session.
    pub user_id: RoxUserIdStr<'static>,
    /// The agent that runs it.
    pub agent_id: Uuid,
    /// What to tell the agent first. Without it the session opens idle.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prompt: Option<String>,
    /// The task the session works on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub task_id: Option<String>,
}

/// Why a session was not opened.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, thiserror::Error)]
#[serde(tag = "code", rename_all = "snake_case")]
pub enum ExtensionSessionError {
    /// The command is malformed.
    #[error("the session command is malformed")]
    InvalidCommand,
    /// There is no such agent for this person.
    #[error("the agent is not available to this person")]
    AgentUnavailable,
    /// The person's plan allows no more agent work now.
    #[error("the person's AI allowance does not cover the session")]
    AllowanceExhausted,
    /// The agent runs on a computer that is not connected.
    #[error("the agent's runtime is not connected")]
    RuntimeUnavailable,
    /// A session already has this id.
    #[error("a session already has this id")]
    IdTaken,
    /// The answer was lost or the open failed part way, so the session may exist.
    #[error("whether the session was opened is not known")]
    OutcomeUnknown,
}

/// Opens sessions for extensions.
pub trait ExtensionSessions: Send + Sync + 'static {
    /// Open the session and hand the agent its first prompt.
    fn open(
        &self,
        command: OpenExtensionSession,
    ) -> Pin<Box<dyn Future<Output = Result<(), ExtensionSessionError>> + Send + '_>>;
}
