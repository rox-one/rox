//! Sessions held to the direct provider: whatever model was selected, every
//! request goes to that provider's model, and a session it cannot serve sends
//! nothing.

use super::util::{self, ScriptedProvider};
use crate::AgentError;
use crate::model::router::ModelRouter;
use ai_toolset::{AsyncToolCollection, ToolSet as AiToolSet};
use rig_core::providers::{anthropic, openai};
use serde_json::{Value, json};
use std::sync::Arc;

const ANSWER: &str = concat!(
    r#"data: {"id":"c","choices":[{"index":0,"delta":{"role":"assistant","content":"hi"},"finish_reason":"stop"}]}"#,
    "\n\n",
    r#"data: {"id":"c","choices":[],"usage":{"prompt_tokens":1,"completion_tokens":1,"total_tokens":2}}"#,
    "\n\ndata: [DONE]\n\n",
);

/// [`router`] whose direct calls go to `base_url`.
fn router_at(
    elsewhere: &ScriptedProvider,
    direct: &ScriptedProvider,
    base_url: &str,
) -> ModelRouter<ScriptedProvider> {
    router(elsewhere, None).with_direct_client(
        openai::CompletionsClient::builder()
            .api_key("test-key")
            .base_url(base_url)
            .http_client(direct.clone())
            .build()
            .unwrap(),
    )
}

/// `elsewhere` serves every provider but the direct one.
fn router(
    elsewhere: &ScriptedProvider,
    direct: Option<&ScriptedProvider>,
) -> ModelRouter<ScriptedProvider> {
    let completions = |transport: &ScriptedProvider| {
        openai::CompletionsClient::builder()
            .api_key("test-key")
            .http_client(transport.clone())
            .build()
            .unwrap()
    };
    let anthropic = anthropic::Client::builder()
        .api_key("test-key")
        .http_client(
            crate::model::anthropic_prompt_layout::AnthropicPromptLayout::new(elsewhere.clone()),
        )
        .build()
        .unwrap();
    let openai = openai::Client::builder()
        .api_key("test-key")
        .http_client(elsewhere.clone())
        .build()
        .unwrap();
    let router = ModelRouter::new(anthropic, openai)
        .with_openai_client("rox", completions(elsewhere))
        .with_rox_fallback(true);
    match direct {
        Some(direct) => router
            .with_openai_client("groq", completions(direct))
            .with_direct_client(completions(direct)),
        None => router,
    }
}

async fn run(
    agent: crate::AgentLoop,
    router: &ModelRouter<ScriptedProvider>,
) -> (util::Collected, String) {
    let toolset: Arc<dyn AiToolSet<()> + Send + Sync> = Arc::new(AsyncToolCollection::<()>::new());
    let mut session = agent
        .test_session_on(
            router,
            true,
            toolset,
            Arc::new(()),
            "Be brief.",
            util::usage_ctx(),
        )
        .await;
    let collected = util::drive(&mut session, "hello").await;
    (collected, session.model.clone())
}

#[tokio::test]
async fn every_selected_model_runs_on_the_direct_provider() {
    for selected in [
        "anthropic/claude-opus-4-8",
        "openai/gpt-5.5",
        "rox/rox-r1-max",
    ] {
        let elsewhere = ScriptedProvider::default();
        let direct = ScriptedProvider::new([ANSWER.to_owned()]);
        let (collected, model) = run(
            util::test_loop().with_model(selected),
            &router(&elsewhere, Some(&direct)),
        )
        .await;

        assert!(collected.error.is_none(), "{:?}", collected.error);
        assert!(elsewhere.requests().is_empty(), "`{selected}` left");
        let bodies = direct.bodies();
        assert_eq!(bodies.len(), 1);
        assert_eq!(bodies[0]["model"], json!("qwen/qwen3.8-27b"));
        // The model is told which one it is, and usage is recorded as it.
        let system: &Value = &bodies[0]["messages"][0];
        assert!(
            system
                .to_string()
                .contains("You are the groq/qwen/qwen3.8-27b model.")
        );
        assert_eq!(model, "groq/qwen/qwen3.8-27b");
    }
}

#[tokio::test]
async fn a_session_the_direct_provider_cannot_serve_sends_nothing() {
    let elsewhere = ScriptedProvider::default();
    let direct = ScriptedProvider::new([ANSWER.to_owned()]);
    let pinned = util::test_loop()
        .with_model("anthropic/claude-opus-4-8")
        .test_pinned();
    let without_key = util::test_loop().with_model("anthropic/claude-opus-4-8");

    for (agent, router) in [
        (pinned, router(&elsewhere, Some(&direct))),
        (without_key, router(&elsewhere, None)),
    ] {
        let (collected, _) = run(agent, &router).await;
        assert!(matches!(collected.error, Some(AgentError::DirectOnly(_))));
    }
    assert!(elsewhere.requests().is_empty());
    assert!(direct.requests().is_empty());
}

#[tokio::test]
async fn a_pinned_model_of_the_direct_provider_still_runs() {
    let elsewhere = ScriptedProvider::default();
    let direct = ScriptedProvider::new([ANSWER.to_owned()]);
    let (collected, _) = run(
        util::test_loop()
            .with_model("groq/openai/gpt-oss-20b")
            .test_pinned(),
        &router(&elsewhere, Some(&direct)),
    )
    .await;
    assert!(collected.error.is_none(), "{:?}", collected.error);
    assert_eq!(direct.bodies()[0]["model"], json!("openai/gpt-oss-20b"));
}

#[tokio::test]
async fn a_private_session_reaches_only_the_provider_itself() {
    let private = || {
        util::test_loop()
            .with_model("groq/openai/gpt-oss-120b")
            .with_private_reach()
            .with_max_tokens(1_200)
    };
    let (elsewhere, direct) = (
        ScriptedProvider::default(),
        ScriptedProvider::new([ANSWER.to_owned()]),
    );
    let provider = router_at(&elsewhere, &direct, "https://api.groq.com/openai/v1");
    let (collected, _) = run(private(), &provider).await;
    assert!(collected.error.is_none(), "{:?}", collected.error);
    assert_eq!(direct.bodies()[0]["model"], json!("openai/gpt-oss-120b"));
    // Without tools the field is left out: the provider refuses an empty list.
    assert_eq!(direct.bodies()[0].get("tools"), None);
    assert_eq!(direct.bodies()[0]["max_tokens"], 1_200);
    assert_eq!(direct.bodies()[0].get("reasoning_effort"), None);

    // Asked to think briefly, it does: thinking counts against the limits.
    let direct = ScriptedProvider::new([ANSWER.to_owned()]);
    let provider = router_at(&elsewhere, &direct, "https://api.groq.com/openai/v1");
    let briefly = private().with_reasoning_effort(crate::ReasoningEffort::Low);
    let (collected, _) = run(briefly, &provider).await;
    assert!(collected.error.is_none(), "{:?}", collected.error);
    assert_eq!(direct.bodies()[0]["reasoning_effort"], "low");

    // A gateway in the provider's place, or no key for it, gets nothing.
    let gateway = ScriptedProvider::new([ANSWER.to_owned()]);
    for router in [
        router_at(&elsewhere, &gateway, "https://gateway.example.com/v1"),
        router(&elsewhere, None),
    ] {
        let (collected, _) = run(private(), &router).await;
        assert!(matches!(collected.error, Some(AgentError::DirectOnly(_))));
    }
    assert!(gateway.requests().is_empty());
    assert!(elsewhere.requests().is_empty());
}
