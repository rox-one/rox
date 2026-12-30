use serde_json::json;

use super::*;

fn frame(value: Value) -> RawJsonRpcMessage {
    serde_json::from_value(value).expect("a JSON-RPC message")
}

fn values(frames: &[RawJsonRpcMessage]) -> Vec<Value> {
    frames
        .iter()
        .map(|frame| serde_json::to_value(frame).expect("a serializable frame"))
        .collect()
}

fn new_session(id: u64) -> Value {
    json!({
        "jsonrpc": "2.0", "id": id, "method": "session/new",
        "params": {"cwd": "/work", "mcpServers": []}
    })
}

fn refusal(id: u64) -> Value {
    json!({
        "jsonrpc": "2.0", "id": id,
        "error": {"code": -32000, "message": "Authentication required"}
    })
}

/// A connection whose agent advertised `methods` in its `initialize` answer.
fn initialized(methods: Value) -> SignIn {
    let mut sign_in = SignIn::default();
    sign_in.outbound(&frame(json!({
        "jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {"protocolVersion": 1}
    })));
    let answer = frame(json!({
        "jsonrpc": "2.0", "id": 0,
        "result": {"protocolVersion": 1, "agentCapabilities": {}, "authMethods": methods}
    }));
    assert_eq!(sign_in.inbound(answer).to_service.len(), 1);
    sign_in
}

fn login() -> Value {
    json!([
        {"id": "key", "name": "API key", "type": "env_var"},
        {"id": "login", "name": "Log in"}
    ])
}

/// Refuse session 1 and return the id of the `authenticate` request.
fn refuse(sign_in: &mut SignIn) -> Value {
    sign_in.outbound(&frame(new_session(1)));
    let step = sign_in.inbound(frame(refusal(1)));
    assert!(step.to_service.is_empty(), "the refusal is held");
    let sent = values(&step.to_agent);
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0]["method"], "authenticate");
    assert_eq!(sent[0]["params"]["methodId"], "login");
    sent[0]["id"].clone()
}

#[test]
fn a_refused_session_opens_after_the_agent_signs_in() {
    let mut sign_in = initialized(login());
    let authenticate = refuse(&mut sign_in);
    assert!(sign_in.is_waiting());

    let step = sign_in.inbound(frame(
        json!({"jsonrpc": "2.0", "id": authenticate, "result": {}}),
    ));

    assert!(step.to_service.is_empty(), "Rox never sent authenticate");
    assert_eq!(values(&step.to_agent), [new_session(1)]);
    assert!(!sign_in.is_waiting());
    let opened = json!({"jsonrpc": "2.0", "id": 1, "result": {"sessionId": "s"}});
    assert_eq!(
        values(&sign_in.inbound(frame(opened.clone())).to_service),
        [opened]
    );
}

#[test]
fn a_second_refusal_reaches_the_service() {
    let mut sign_in = initialized(login());
    let authenticate = refuse(&mut sign_in);
    sign_in.inbound(frame(
        json!({"jsonrpc": "2.0", "id": authenticate, "result": {}}),
    ));

    let step = sign_in.inbound(frame(refusal(1)));

    assert_eq!(values(&step.to_service), [refusal(1)]);
    assert!(step.to_agent.is_empty());
}

#[test]
fn a_failed_sign_in_reports_the_refusal_not_its_own_error() {
    let mut sign_in = initialized(login());
    let authenticate = refuse(&mut sign_in);

    let step = sign_in.inbound(frame(json!({
        "jsonrpc": "2.0", "id": authenticate,
        "error": {"code": -32603, "message": "Method not implemented."}
    })));

    assert_eq!(values(&step.to_service), [refusal(1)]);
    assert!(step.to_agent.is_empty());
}

#[test]
fn sessions_refused_together_share_one_sign_in() {
    let mut sign_in = initialized(login());
    let authenticate = refuse(&mut sign_in);
    sign_in.outbound(&frame(new_session(2)));

    let step = sign_in.inbound(frame(refusal(2)));
    assert!(step.to_agent.is_empty() && step.to_service.is_empty());

    let step = sign_in.inbound(frame(
        json!({"jsonrpc": "2.0", "id": authenticate, "result": {}}),
    ));
    assert_eq!(values(&step.to_agent), [new_session(1), new_session(2)]);
}

#[test]
fn an_answer_after_giving_up_is_dropped() {
    let mut sign_in = initialized(login());
    let authenticate = refuse(&mut sign_in);

    assert_eq!(values(&sign_in.give_up()), [refusal(1)]);
    let step = sign_in.inbound(frame(
        json!({"jsonrpc": "2.0", "id": authenticate, "result": {}}),
    ));

    assert!(step.to_agent.is_empty() && step.to_service.is_empty());
}

#[test]
fn an_agent_without_a_login_of_its_own_is_not_asked() {
    for methods in [
        json!([]),
        json!([{"id": "terminal-login", "name": "Terminal", "type": "terminal"}]),
    ] {
        let mut sign_in = initialized(methods);
        sign_in.outbound(&frame(new_session(1)));

        let step = sign_in.inbound(frame(refusal(1)));

        assert_eq!(values(&step.to_service), [refusal(1)]);
        assert!(step.to_agent.is_empty());
    }
}

#[test]
fn other_errors_and_other_requests_pass_through() {
    let mut sign_in = initialized(login());
    sign_in.outbound(&frame(new_session(1)));
    let broken = json!({
        "jsonrpc": "2.0", "id": 1, "error": {"code": -32603, "message": "no such directory"}
    });
    assert_eq!(
        values(&sign_in.inbound(frame(broken.clone())).to_service),
        [broken]
    );
    // A prompt cannot be sent twice, so its refusal is only reported.
    sign_in.outbound(&frame(json!({
        "jsonrpc": "2.0", "id": 2, "method": "session/prompt",
        "params": {"sessionId": "s", "prompt": []}
    })));
    assert_eq!(
        values(&sign_in.inbound(frame(refusal(2))).to_service),
        [refusal(2)]
    );
}

#[test]
fn a_slow_sign_in_goes_on_after_its_refusals_are_released() {
    let mut sign_in = initialized(login());
    let authenticate = refuse(&mut sign_in);

    assert_eq!(values(&sign_in.release()), [refusal(1)]);
    assert!(sign_in.is_waiting() && !sign_in.is_holding());

    // The next try joins the login that is open already.
    sign_in.outbound(&frame(new_session(2)));
    let step = sign_in.inbound(frame(refusal(2)));
    assert!(step.to_agent.is_empty() && step.to_service.is_empty());
    let step = sign_in.inbound(frame(
        json!({"jsonrpc": "2.0", "id": authenticate, "result": {}}),
    ));
    assert_eq!(values(&step.to_agent), [new_session(2)]);
}
