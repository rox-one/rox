use super::*;
use reqwest::StatusCode;
use rig_core::http_client::Error;

fn bodies(request: Value) -> Vec<Value> {
    attempts(&serde_json::to_vec(&request).unwrap())
        .into_iter()
        .map(|attempt| {
            let body: Value = serde_json::from_slice(&attempt.body).unwrap();
            assert_eq!(body["model"], attempt.model);
            body
        })
        .collect()
}

fn models(bodies: &[Value]) -> Vec<&str> {
    bodies
        .iter()
        .map(|body| body["model"].as_str().unwrap())
        .collect()
}

fn image() -> Value {
    json!({ "type": "image_url", "image_url": { "url": "data:image/webp;base64,AA==" } })
}

#[test]
fn the_named_model_is_first_and_every_other_follows() {
    let request = json!({ "model": "openai/gpt-oss-120b", "messages": [] });
    assert_eq!(
        models(&bodies(request)),
        [
            "openai/gpt-oss-120b",
            "qwen/qwen3.8-27b",
            "openai/gpt-oss-20b"
        ]
    );
    assert!(bodies(json!({ "model": "someone/else", "messages": [] })).is_empty());
    assert!(attempts(b"not json").is_empty());
}

#[test]
fn a_request_carries_only_what_the_provider_and_model_take() {
    let bodies = bodies(json!({
        "model": "qwen/qwen3.8-27b",
        "messages": [
            { "role": "user", "content": "hi" },
            { "role": "assistant", "content": "a", "reasoning_content": "r", "reasoning": "r" },
        ],
        "max_tokens": 40_000,
        "stream": true,
        "thinking": { "type": "adaptive" },
        "output_config": { "effort": "high" },
    }));
    let [qwen, large, _] = bodies.as_slice() else {
        panic!("three models");
    };
    for body in &bodies {
        assert_eq!(body["stream"], true);
        assert!(body.get("thinking").is_none());
        assert!(body.get("output_config").is_none());
        assert_eq!(
            body["messages"][1],
            json!({ "role": "assistant", "content": "a" })
        );
    }
    assert_eq!(qwen["max_tokens"], 16_384);
    assert_eq!(qwen["reasoning_format"], "hidden");
    assert!(qwen.get("include_reasoning").is_none());
    assert_eq!(large["max_tokens"], 40_000);
    assert_eq!(large["include_reasoning"], false);
    assert!(large.get("reasoning_format").is_none());
}

#[test]
fn only_a_request_to_think_briefly_is_passed_on() {
    let effort = |value: &str| {
        let request = json!({
            "model": "openai/gpt-oss-120b", "messages": [], "reasoning_effort": value,
        });
        bodies(request)
            .iter()
            .map(|body| body.get("reasoning_effort").cloned())
            .collect::<Vec<_>>()
    };
    assert_eq!(effort("low"), vec![Some(json!("low")); 3]);
    for other in ["none", "high", "xhigh"] {
        assert_eq!(effort(other), vec![None; 3], "{other}");
    }
}

#[test]
fn images_stay_with_a_model_that_reads_them() {
    let bodies = bodies(json!({
        "model": "openai/gpt-oss-20b",
        "messages": [
            { "role": "user", "content": [{ "type": "text", "text": "first" }, image(), image()] },
            { "role": "user", "content": [image(), image()] },
        ],
    }));
    assert_eq!(models(&bodies), ["qwen/qwen3.8-27b"]);
    let first = &bodies[0]["messages"][0]["content"];
    assert_eq!(first[1]["text"], OMITTED_IMAGE);
    assert_eq!(first[2], image());
    assert_eq!(
        bodies[0]["messages"][1]["content"],
        json!([image(), image()])
    );
}

#[test]
fn only_the_models_own_failures_move_on() {
    let status = |code: u16, body: &str| {
        Error::InvalidStatusCodeWithMessage(StatusCode::from_u16(code).unwrap(), body.to_owned())
    };
    for code in [408, 413, 429, 498, 500, 503] {
        assert!(another_model_may_answer(&status(code, "")), "{code}");
    }
    for code in [400, 401, 403, 404, 422] {
        assert!(!another_model_may_answer(&status(code, "")), "{code}");
    }
    assert!(another_model_may_answer(&status(
        400,
        r#"{"error":{"code":"model_decommissioned"}}"#
    )));
    assert!(!another_model_may_answer(&status(
        400,
        r#"{"error":{"code":"context_length_exceeded"}}"#
    )));
    assert!(another_model_may_answer(&Error::Instance(
        std::io::Error::other("connection refused").into()
    )));
    // A refused budget or an interrupted record is not the model's failure.
    assert!(!another_model_may_answer(&Error::Instance(Box::new(
        crate::MeteringError::Stopped
    ))));
}

#[test]
fn an_asked_model_is_kept_only_when_direct_calls_run_on_it() {
    for (asked, id) in [
        ("groq/gpt-oss-120b", Some("openai/gpt-oss-120b")),
        ("groq/openai/gpt-oss-20b", Some("openai/gpt-oss-20b")),
        ("groq/whisper-large-v3", None),
        ("rox/openai/gpt-oss-20b", None),
        ("openai/gpt-oss-20b", None),
    ] {
        assert_eq!(direct_model_id(asked), id, "`{asked}`");
    }
}
