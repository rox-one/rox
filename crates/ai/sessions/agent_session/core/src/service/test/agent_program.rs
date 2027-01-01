use super::*;
use serde_json::json;

fn initialize() -> Message {
    Message::ToRuntime(ToRuntimeMessage::Acp(AcpMessage(
        RawJsonRpcMessage::request(
            "initialize".into(),
            json!({"protocolVersion": 1}),
            RequestId::Number(1),
        )
        .unwrap(),
    )))
}

fn announced(name: &str) -> Message {
    Message::ToServer(ToServerMessage::Acp(AcpMessage(
        RawJsonRpcMessage::response(
            RequestId::Number(1),
            Ok(json!({
                "protocolVersion": 1,
                "agentInfo": {"name": name, "version": "1.0.0"}
            })),
        ),
    )))
}

fn claude_tool_call() -> Message {
    Message::ToServer(ToServerMessage::Acp(AcpMessage(
        RawJsonRpcMessage::notification(
            "session/update".into(),
            json!({
                "sessionId": "runtime-session",
                "update": {
                    "sessionUpdate": "tool_call",
                    "toolCallId": "call-1",
                    "title": "List files",
                    "_meta": {"claudeCode": {"toolName": "Bash"}}
                }
            }),
        )
        .unwrap(),
    )))
}

#[tokio::test]
async fn stores_the_program_once_the_runtime_names_it() {
    let cases: [(&[Message], &[&str]); 4] = [
        (&[initialize(), announced("codex-acp")], &["codex"]),
        // A bridge names itself; the first tool call tells what it wraps.
        (
            &[
                initialize(),
                announced("macrod-herdr"),
                claude_tool_call(),
                claude_tool_call(),
            ],
            &["claude-code"],
        ),
        (&[initialize(), announced("macrod-herdr")], &[]),
        (&[initialize(), announced("some-new-agent")], &[]),
    ];
    for (frames, expected) in cases {
        let fx = fixture();
        let mut logs = connection(fx.repo.clone());
        append_all(&mut logs, fx.session, frames).await;
        let stored: Vec<_> = fx.repo.stored_programs();
        assert_eq!(
            stored,
            expected
                .iter()
                .map(|program| (fx.session, *program))
                .collect::<Vec<_>>(),
        );
    }
}

#[tokio::test]
async fn a_reconnect_stores_the_new_program_and_never_the_old_one_again() {
    let fx = fixture();
    let mut first = connection(fx.repo.clone());
    append_all(
        &mut first,
        fx.session,
        &[initialize(), announced("codex-acp")],
    )
    .await;

    let mut second = connection(fx.repo.clone());
    append_all(
        &mut second,
        fx.session,
        &[initialize(), announced("claude-agent-acp")],
    )
    .await;

    assert_eq!(
        fx.repo.stored_programs(),
        [(fx.session, "codex"), (fx.session, "claude-code")],
    );
}

async fn append_all(
    logs: &mut impl AgentSessionLogWriter,
    session: AgentSessionId,
    frames: &[Message],
) {
    for content in frames {
        logs.append(AgentSessionLog {
            agent_session_id: session,
            user_id: None,
            content: content.clone(),
            logged_at: None,
        })
        .await
        .unwrap();
    }
}
