//! Sessions an extension starts for a person.
//!
//! The service that runs the extension's calls checks what the extension may do. The harness
//! opens the session as it opens the person's own, so the agent keeps its model, instructions
//! and tools, and the person's plan pays for it.

use std::{future::Future, pin::Pin};

use agent_runtime_protocol_core::action::AgentActionId;
use bot_id::BotId;
use model_owner::Owner;
use rox_user_id::user_id::RoxUserIdStr;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::{
    error::{AgentSessionError, Result as SessionResult},
    model::AgentSessionId,
    ports::{AgentSessionLogRepo, AgentSessionRepo},
};

/// One session to open for a person.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OpenExtensionSession {
    /// Id to open the session under. The same start always sends the same id, so a repeat
    /// finds the session of the first one instead of running the work twice. Once the person
    /// deletes that session, the id is free and the start runs anew.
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
    /// The agent's runtime is not available, and no session holds the work.
    #[error("the agent did not get the work")]
    RuntimeUnavailable,
    /// Another person's or another agent's session already has this id.
    #[error("another session already has this id")]
    IdTaken,
    /// The answer was lost or the open failed part way, so the session may exist. The
    /// same start sent again tells, and never runs the work twice.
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

impl OpenExtensionSession {
    /// Id of the first prompt, the same for every copy of the start, so the agent gets it once.
    #[must_use]
    pub fn prompt_id(&self) -> AgentActionId {
        AgentActionId::from_uuid(Uuid::new_v5(&self.session_id, b"first-prompt"))
    }
}

/// Where the first prompt of a start is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FirstPromptPlace {
    /// Neither sent nor waiting.
    Nowhere,
    /// In the session's queue after a send that failed before the agent could get it. Nothing
    /// sends it again by itself.
    Waiting,
    /// In the queue after a send that failed half way, so the agent may have got it.
    Unsure,
    /// Sent to the agent.
    Sent,
}

/// How far an earlier start of a session got.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EarlierStart {
    /// Who the session belongs to.
    pub owner: Owner,
    /// The agent that runs it.
    pub agent: BotId,
    /// Where the first prompt is.
    pub prompt: FirstPromptPlace,
    /// Whether the session is linked to a task.
    pub has_task: bool,
}

/// Reads what an earlier start left behind.
pub trait EarlierStarts: Send + Sync + 'static {
    /// The session under this id, if there is one.
    fn find(
        &self,
        id: AgentSessionId,
        prompt: AgentActionId,
    ) -> Pin<Box<dyn Future<Output = SessionResult<Option<EarlierStart>>> + Send + '_>>;
}

impl<Sessions: AgentSessionRepo + AgentSessionLogRepo> EarlierStarts for Sessions {
    fn find(
        &self,
        id: AgentSessionId,
        prompt: AgentActionId,
    ) -> Pin<Box<dyn Future<Output = SessionResult<Option<EarlierStart>>> + Send + '_>> {
        Box::pin(async move {
            let session = match AgentSessionRepo::get(self, id).await {
                Ok(session) => session,
                Err(AgentSessionError::NotFound(_)) => return Ok(None),
                Err(error) => return Err(error),
            };
            // The queue is read first: a prompt is logged before it is sent, and one that could
            // not be sent waits in the queue again.
            let queue = self.list_queued_actions(id).await?;
            let queued = queue.iter().any(|waiting| waiting.action_id == prompt);
            let prompt = match (queued, self.holds_prompt(id, prompt).await?) {
                (false, false) => FirstPromptPlace::Nowhere,
                (true, false) => FirstPromptPlace::Waiting,
                (true, true) => FirstPromptPlace::Unsure,
                (false, true) => FirstPromptPlace::Sent,
            };
            Ok(Some(EarlierStart {
                owner: session.owner_id,
                agent: session.bot_id,
                prompt,
                has_task: session.task_id.is_some(),
            }))
        })
    }
}
