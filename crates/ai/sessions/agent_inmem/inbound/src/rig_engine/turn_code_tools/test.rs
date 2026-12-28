use super::*;
use mcp_toolset::ListedServer;
use rmcp::{ServerHandler, ServiceExt};

/// Answers every call with the arguments it received.
struct StubServer;
impl ServerHandler for StubServer {
    async fn call_tool(
        &self,
        request: rmcp::model::CallToolRequestParams,
        _context: rmcp::service::RequestContext<rmcp::RoleServer>,
    ) -> Result<rmcp::model::CallToolResponse, rmcp::ErrorData> {
        Ok(
            rmcp::model::CallToolResult::structured(serde_json::Value::Object(
                request.arguments.unwrap_or_default(),
            ))
            .into(),
        )
    }
}

/// The internal server listing `names` with a fixture description each.
async fn listed(
    names: &[&str],
) -> (
    rmcp::service::RunningService<rmcp::RoleServer, StubServer>,
    RemoteMcpToolSet,
) {
    let (server_io, client_io) = tokio::io::duplex(4096);
    let (server, client) = tokio::join!(
        StubServer.serve(server_io),
        mcp_toolset::client_info().serve(client_io),
    );
    let tools = names
        .iter()
        .map(|name| {
            rmcp::model::Tool::new(
                (*name).to_owned(),
                "Listed when the session connected",
                std::sync::Arc::new(serde_json::Map::new()),
            )
        })
        .collect();
    let remote = RemoteMcpToolSet::from_listed(
        vec![ListedServer {
            name: ROX_INTERNAL_MCP_NAME.into(),
            client: std::sync::Arc::new(client.unwrap()),
            tools,
            trace_context: mcp_toolset::TraceContext::Withhold,
        }],
        None,
    );
    (server.unwrap(), remote)
}

fn names(catalog: &[SearchableTool]) -> Vec<&str> {
    let mut names: Vec<&str> = catalog.iter().map(|tool| tool.name.as_str()).collect();
    names.sort_unstable();
    names
}

/// Whatever the session listed when it connected, a turn shows its model
/// the code tools of its own kind, and the other tools as listed.
#[tokio::test]
async fn a_turn_shows_its_own_kinds_code_tools() {
    let (server, remote) = listed(&["ExecuteCode", "DescribeCodeTools", "link_task"]).await;
    for kind in [CodeModeKind::TypeScript, CodeModeKind::Permissions] {
        let tools = TurnCodeTools::new(remote.clone(), kind, None);
        let catalog = ToolSet::<()>::searchable_catalog(&tools);
        let expected = agent_code_mode_inbound::toolset::session_toolset(kind);
        let execute = catalog
            .iter()
            .find(|tool| tool.name == "mcp__rox_internal__ExecuteCode")
            .unwrap();
        assert_eq!(
            execute.description,
            expected.tools["ExecuteCode"].description
        );
        assert_eq!(
            serde_json::to_value(&execute.schema).unwrap(),
            serde_json::Value::Object(expected.tools["ExecuteCode"].input_schema.clone())
        );
        let other = catalog
            .iter()
            .find(|tool| tool.name == "mcp__rox_internal__link_task")
            .unwrap();
        assert_eq!(other.description, "Listed when the session connected");
        // Nothing the session didn't list appears.
        assert_eq!(catalog.len(), 3);
    }
    server.cancel().await.unwrap();
}

/// `ExecuteCode` runs in the turn the model is answering, whatever turn the
/// model wrote, unless the call may repeat an earlier turn's write. Other
/// tools' arguments go out as written.
#[tokio::test]
async fn execute_code_is_sent_with_the_turn_the_model_is_answering() {
    let (server, remote) = listed(&["ExecuteCode", "link_task"]).await;
    let turn = AgentActionId::from_uuid(rox_uuid::Uuid::from_u128(7));
    let user =
        rox_user_id::user_id::RoxUserIdStr::parse_from_str("macro|user@example.com").unwrap();
    let conversation = TurnCodeTools::new(remote.clone(), CodeModeKind::TypeScript, Some(turn));
    let unseen = super::super::unseen::CodeModeOnly::new(remote, Some(turn));
    let tools: [&dyn ToolSet<()>; 2] = [&conversation, &unseen];
    for tools in tools {
        for written in [
            serde_json::json!({"source": "x", "turn_id": rox_uuid::Uuid::from_u128(1)}),
            serde_json::json!({"source": "x", "turn_id": "current"}),
            serde_json::json!({"source": "x"}),
        ] {
            let sent = tools
                .dispatch_tool_call(
                    (),
                    RequestContext::new(user.clone()),
                    "mcp__rox_internal__ExecuteCode",
                    &written,
                )
                .await
                .unwrap()
                .unwrap();
            assert_eq!(
                sent,
                serde_json::json!({"source": "x", "turn_id": turn.to_string()})
            );
        }
    }

    let guarded = serde_json::json!({
        "source": "x",
        "execution_id": rox_uuid::Uuid::from_u128(9),
        "turn_id": rox_uuid::Uuid::from_u128(1),
    });
    let sent = ToolSet::<()>::dispatch_tool_call(
        &conversation,
        (),
        RequestContext::new(user.clone()),
        "mcp__rox_internal__ExecuteCode",
        &guarded,
    )
    .await
    .unwrap()
    .unwrap();
    assert_eq!(sent, guarded);

    let written = serde_json::json!({"turn_id": "kept"});
    let sent = ToolSet::<()>::dispatch_tool_call(
        &conversation,
        (),
        RequestContext::new(user),
        "mcp__rox_internal__link_task",
        &written,
    )
    .await
    .unwrap()
    .unwrap();
    assert_eq!(sent, written);
    server.cancel().await.unwrap();
}

/// The permission tools reach a permissions turn's model, never a
/// TypeScript turn's, even from a list made on a permissions turn.
#[tokio::test]
async fn only_a_permissions_turn_shows_the_permission_tools() {
    let (server, remote) = listed(&["ExecuteCode", "ShowPermissions", "ChangePermissions"]).await;
    let catalog = ToolSet::<()>::searchable_catalog(&TurnCodeTools::new(
        remote.clone(),
        CodeModeKind::TypeScript,
        None,
    ));
    assert_eq!(names(&catalog), ["mcp__rox_internal__ExecuteCode"]);
    let catalog = ToolSet::<()>::searchable_catalog(&TurnCodeTools::new(
        remote,
        CodeModeKind::Permissions,
        None,
    ));
    assert_eq!(
        names(&catalog),
        [
            "mcp__rox_internal__ChangePermissions",
            "mcp__rox_internal__ExecuteCode",
            "mcp__rox_internal__ShowPermissions",
        ]
    );
    server.cancel().await.unwrap();
}
