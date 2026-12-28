use agent_session_core::extension_sessions::{
    ExtensionSessionError, ExtensionSessions, OpenExtensionSession,
};
use rox_user_id::user_id::RoxUserIdStr;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::coding_agents_client::{
    CodingAgentsClient,
    test::{Reply, server},
};

async fn answer(reply: Reply) -> Result<(), ExtensionSessionError> {
    let server = server(vec![reply]).await;
    let result = CodingAgentsClient::new(&format!("{}/agent-harness", server.url), "test-key")
        .unwrap()
        .open(OpenExtensionSession {
            session_id: Uuid::from_u128(1),
            user_id: RoxUserIdStr::try_from("macro|person@example.com".to_owned()).unwrap(),
            agent_id: Uuid::from_u128(2),
            prompt: Some("Do the task".to_owned()),
            task_id: Some(Uuid::from_u128(3).to_string()),
        })
        .await;
    let requests = server.requests.lock().unwrap();
    assert_eq!(requests.len(), 1, "an opening is never repeated");
    let head = requests[0].head.to_lowercase();
    assert!(head.starts_with("post /agent-harness/internal/extension-sessions "));
    assert!(head.contains("x-internal-auth-key: test-key"));
    assert_eq!(
        requests[0].body,
        json!({
            "session_id": "00000000-0000-0000-0000-000000000001",
            "user_id": "macro|person@example.com",
            "agent_id": "00000000-0000-0000-0000-000000000002",
            "prompt": "Do the task",
            "task_id": "00000000-0000-0000-0000-000000000003",
        })
    );
    result
}

#[tokio::test]
async fn an_opened_session_is_reported() {
    assert_eq!(answer(Reply::json(201, Value::Null)).await, Ok(()));
}

#[tokio::test]
async fn the_routes_own_refusals_come_through() {
    for (status, code, error) in [
        (409, "id_taken", ExtensionSessionError::IdTaken),
        (
            409,
            "runtime_unavailable",
            ExtensionSessionError::RuntimeUnavailable,
        ),
        (
            402,
            "allowance_exhausted",
            ExtensionSessionError::AllowanceExhausted,
        ),
        (
            404,
            "agent_unavailable",
            ExtensionSessionError::AgentUnavailable,
        ),
    ] {
        let reply = Reply::json(status, json!({ "code": code }));
        assert_eq!(answer(reply).await, Err(error));
    }
}

/// A gateway's error page or a lost answer does not say that no session was opened.
#[tokio::test]
async fn an_unclear_answer_leaves_the_outcome_unknown() {
    let mut page = Reply::json(404, Value::Null);
    page.body = "<html>no route</html>".to_owned();
    for reply in [
        page,
        Reply::json(502, json!({ "code": "id_taken" })),
        Reply::json(200, Value::Null),
    ] {
        assert_eq!(
            answer(reply).await,
            Err(ExtensionSessionError::OutcomeUnknown)
        );
    }
}
