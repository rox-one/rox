//! Wire format shared by the internal extension routes and their service client.

use rox_user_id::user_id::RoxUserIdStr;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::agent_tools::{ManagementError, PackageToolRegistration};

/// Header that carries the internal key.
pub const INTERNAL_KEY_HEADER: &str = "x-internal-auth-key";

/// Route suffixes beneath the internal extension agent mount.
pub mod paths {
    /// `ExtensionManagement::search`.
    pub const SEARCH: &str = "/search";
    /// `ExtensionManagement::read`.
    pub const READ: &str = "/read";
    /// `ExtensionManagement::list`.
    pub const LIST: &str = "/list";
    /// `ExtensionManagement::health`.
    pub const HEALTH: &str = "/health";
    /// `ExtensionManagement::surfaces`.
    pub const SURFACES: &str = "/surfaces";
    /// `ExtensionManagement::plan`.
    pub const PLAN: &str = "/plan";
    /// `ExtensionManagement::apply`.
    pub const APPLY: &str = "/apply";
    /// `ExtensionManagement::revoke`.
    pub const REVOKE: &str = "/revoke";
    /// `ExtensionManagement::delete_data`.
    pub const DELETE_DATA: &str = "/delete-data";
    /// `ExtensionManagement::set_safe_mode`.
    pub const SET_SAFE_MODE: &str = "/set-safe-mode";
    /// `ExtensionManagement::package_tools`.
    pub const PACKAGE_TOOLS: &str = "/package-tools";
    /// `ExtensionManagement::validate_tool_input`.
    pub const VALIDATE_TOOL_INPUT: &str = "/validate-tool-input";
    /// `ExtensionManagement::run_package_tool`.
    pub const RUN_PACKAGE_TOOL: &str = "/run-package-tool";
    /// `HostToolDecision::decide`.
    pub const DECIDE: &str = "/decide";
    /// `ExtensionManagement::package_agent_context`.
    pub const PACKAGE_AGENT_CONTEXT: &str = "/package-agent-context";
}

/// One request: the acting user and session from the agent's turn, and the method's input.
#[derive(Debug, Serialize, Deserialize)]
pub struct LinkRequest<T> {
    /// The acting user of the turn.
    pub user_id: RoxUserIdStr<'static>,
    /// The agent session, when known.
    #[serde(default)]
    pub session_id: Option<Uuid>,
    /// The method's input.
    pub body: T,
}

/// One reply: the method's output or its refusal.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LinkReply<T> {
    /// The method's output.
    Ok(T),
    /// The refusal a model reads.
    Err(ManagementError),
}

impl<T> From<Result<T, ManagementError>> for LinkReply<T> {
    fn from(result: Result<T, ManagementError>) -> Self {
        match result {
            Ok(value) => Self::Ok(value),
            Err(error) => Self::Err(error),
        }
    }
}

impl<T> From<LinkReply<T>> for Result<T, ManagementError> {
    fn from(reply: LinkReply<T>) -> Self {
        match reply {
            LinkReply::Ok(value) => Ok(value),
            LinkReply::Err(error) => Err(error),
        }
    }
}

/// Input of [`paths::VALIDATE_TOOL_INPUT`].
#[derive(Debug, Serialize, Deserialize)]
pub struct ValidateBody {
    /// The listed tool.
    pub registration: PackageToolRegistration,
    /// The arguments.
    pub input: serde_json::Value,
}

/// Input of [`paths::RUN_PACKAGE_TOOL`].
#[derive(Debug, Serialize, Deserialize)]
pub struct RunBody {
    /// The listed tool.
    pub registration: PackageToolRegistration,
    /// Call id.
    pub call_id: Uuid,
    /// The validated arguments.
    pub input: serde_json::Value,
}
