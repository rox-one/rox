//! The code-mode tools a conversation turn shows its model, as the turn's
//! code-mode kind defines them. A session lists its MCP tools once, when it
//! connects, so a turn whose kind differs from that list's (the owner's flag
//! changed since) would otherwise read the other kind's `ExecuteCode`; the
//! internal MCP runs every call as the turn's kind either way.
//!
//! The permission tools (`ShowPermissions`, `ChangePermissions`) are shown
//! only on a [`CodeModeKind::Permissions`] turn, and only when the internal
//! server listed them at connect: a session that connected on a TypeScript
//! turn gets them once it reconnects.

use agent_code_mode_core::CodeModeKind;
use ai_toolset::{RequestContext, SearchableTool, ToolCallFuture, ToolInfo, ToolSet};
use mcp_toolset::RemoteMcpToolSet;

use agent_inmem_core::mcp::{CODE_MODE_MCP_TOOLS, ROX_INTERNAL_MCP_NAME};
use agent_runtime_protocol_core::action::AgentActionId;

const EXECUTE_CODE: &str = "mcp__rox_internal__ExecuteCode";

/// Calls a session's MCP tool in the turn the model is answering.
///
/// `ExecuteCode` names its turn, and the harness runs it only in the session's
/// current one. The model copies that ID from its prompt, and some models
/// write another turn's or an invented one, which refuses every program they
/// send. This process made the call, so it knows the turn and sends its own
/// ID whatever the model wrote. A call that outlives its turn still names
/// that turn, so the harness still refuses it.
///
/// A call with its own `execution_id` guards a write against running twice.
/// Resent from an earlier turn, it keeps the turn it names, and the harness
/// refuses it: under this turn's ID it would count as a new program and
/// write again.
pub(super) fn call_in_turn<'a, Context: Send + Sync + 'static>(
    tools: &'a RemoteMcpToolSet,
    turn: Option<AgentActionId>,
    context: Context,
    request_context: RequestContext,
    tool_name: &'a str,
    json: &'a serde_json::Value,
) -> ToolCallFuture<'a> {
    let arguments = match (turn, json) {
        (Some(turn), serde_json::Value::Object(arguments))
            if tool_name == EXECUTE_CODE
                && !guards_a_write(arguments)
                && tools.server_of(tool_name) == Some(ROX_INTERNAL_MCP_NAME) =>
        {
            let mut arguments = arguments.clone();
            arguments.insert("turn_id".to_owned(), turn.to_string().into());
            serde_json::Value::Object(arguments)
        }
        _ => return tools.dispatch_tool_call(context, request_context, tool_name, json),
    };
    Box::pin(async move {
        tools
            .dispatch_tool_call(context, request_context, tool_name, &arguments)
            .await
    })
}

/// Whether an `ExecuteCode` call names both the execution it may repeat and a
/// turn.
fn guards_a_write(arguments: &serde_json::Map<String, serde_json::Value>) -> bool {
    ["execution_id", "turn_id"].iter().all(|name| {
        arguments
            .get(*name)
            .and_then(serde_json::Value::as_str)
            .and_then(|id| uuid::Uuid::parse_str(id).ok())
            .is_some_and(|id| !id.is_nil())
    })
}

/// The permission tools as a turn's model sees them.
pub(super) const PERMISSION_MCP_TOOLS: &[&str] = &[
    "mcp__rox_internal__ShowPermissions",
    "mcp__rox_internal__ChangePermissions",
];

/// The session's MCP tools, with the internal server's code-mode tools
/// described as `kind`'s.
pub(super) struct TurnCodeTools {
    tools: RemoteMcpToolSet,
    kind: CodeModeKind,
    /// The turn the model is answering.
    turn: Option<AgentActionId>,
    /// `kind`'s code-mode tools, by their mangled names.
    code_tools: Vec<SearchableTool>,
}

impl TurnCodeTools {
    pub(super) fn new(
        tools: RemoteMcpToolSet,
        kind: CodeModeKind,
        turn: Option<AgentActionId>,
    ) -> Self {
        let code_tools = agent_code_mode_inbound::toolset::session_toolset(kind)
            .tools
            .iter()
            .map(|(name, tool)| SearchableTool {
                name: format!("mcp__{ROX_INTERNAL_MCP_NAME}__{name}"),
                description: tool.description.clone(),
                schema: schemars::Schema::from(tool.input_schema.clone()),
            })
            .collect();
        Self {
            tools,
            kind,
            turn,
            code_tools,
        }
    }

    fn internal(&self, name: &str) -> bool {
        self.tools.server_of(name) == Some(ROX_INTERNAL_MCP_NAME)
    }
}

impl<Context: Send + Sync + 'static> ToolSet<Context> for TurnCodeTools {
    fn dispatch_tool_call<'a>(
        &'a self,
        context: Context,
        request_context: RequestContext,
        tool_name: &'a str,
        json: &'a serde_json::Value,
    ) -> ToolCallFuture<'a> {
        call_in_turn(
            &self.tools,
            self.turn,
            context,
            request_context,
            tool_name,
            json,
        )
    }

    fn request_schemas(&self) -> Option<Vec<ai_toolset::RequestSchema>> {
        ToolSet::<Context>::request_schemas(&self.tools)
    }

    /// The session's tools, the internal server's code tools replaced by
    /// the turn's kind's, and its permission tools only on a permissions
    /// turn.
    fn searchable_catalog(&self) -> Vec<SearchableTool> {
        ToolSet::<Context>::searchable_catalog(&self.tools)
            .into_iter()
            .filter(|tool| {
                self.kind == CodeModeKind::Permissions
                    || !(PERMISSION_MCP_TOOLS.contains(&tool.name.as_str())
                        && self.internal(&tool.name))
            })
            .map(|tool| {
                let ours =
                    CODE_MODE_MCP_TOOLS.contains(&tool.name.as_str()) && self.internal(&tool.name);
                match self.code_tools.iter().find(|code| code.name == tool.name) {
                    Some(code) if ours => code.clone(),
                    _ => tool,
                }
            })
            .collect()
    }

    fn searchable_toolset_names(&self) -> Vec<String> {
        ToolSet::<Context>::searchable_toolset_names(&self.tools)
    }

    fn routing_description<'a>(&'a self, tool_name: &'a str) -> Option<ToolInfo> {
        ToolSet::<Context>::routing_description(&self.tools, tool_name)
    }
}

#[cfg(test)]
#[path = "turn_code_tools/test.rs"]
mod test;
