//! What a turn's model calls used is recorded as each call ends.
//!
//! A free routine run is stopped by what is on record. Were a turn recorded
//! once, when it ends, a long one would pass its bound unseen.

use super::util;
use crate::AgentLoop;
use ai_toolset::{
    AsyncTool, RequestContext, ServiceContext, ToolAnnotated, ToolAnnotations, ToolResult,
};
use ai_usage_core::{UsageAmount, UsageEvent, UsageRecorder};
use async_trait::async_trait;
use rig_core::completion::Usage;
use rig_core::test_utils::{MockCompletionModel, MockStreamEvent};
use schemars::JsonSchema;
use serde::Deserialize;
use std::sync::{Arc, Mutex};

/// A model priced by the turn's tokens, not call by call at the wire.
const MODEL: &str = "rox/rox-r1-max";

#[derive(Default)]
struct Recorded(Mutex<Vec<UsageAmount>>);

impl UsageRecorder for Recorded {
    fn record(&self, event: UsageEvent) {
        self.0.lock().unwrap().push(event.amount);
    }
}

#[derive(Clone)]
struct TestCtx {
    recorded: Arc<Recorded>,
    seen_by_tool: Arc<Mutex<Vec<usize>>>,
}

/// Notes how many calls are on record while it runs.
#[derive(Deserialize, JsonSchema)]
#[schemars(title = "look", description = "Looks at the record.")]
struct Look {}

impl ToolAnnotated for Look {
    const ANNOTATIONS: ToolAnnotations = ToolAnnotations::read_only("Look");
}

#[async_trait]
impl AsyncTool<TestCtx> for Look {
    type Output = serde_json::Value;

    async fn call(
        &self,
        context: ServiceContext<TestCtx>,
        _request: RequestContext,
    ) -> ToolResult<Self::Output> {
        let recorded = context.recorded.0.lock().unwrap().len();
        context.seen_by_tool.lock().unwrap().push(recorded);
        Ok(serde_json::json!({}))
    }
}

fn used(input_tokens: u64, output_tokens: u64) -> MockStreamEvent {
    MockStreamEvent::final_response(Usage {
        input_tokens,
        output_tokens,
        total_tokens: input_tokens + output_tokens,
        ..Usage::new()
    })
}

fn tokens(input: u64, output: u64) -> UsageAmount {
    UsageAmount::Tokens {
        input,
        output,
        cache_read: 0,
        cache_write: 0,
    }
}

#[tokio::test]
async fn each_call_is_on_record_before_its_tools_run() {
    let look = |id: &str| MockStreamEvent::tool_call(id, "look", serde_json::json!({}));
    let model = MockCompletionModel::from_stream_turns([
        vec![look("call-1"), used(100, 10)],
        vec![look("call-2"), used(200, 20)],
        vec![MockStreamEvent::text("done"), used(300, 30)],
    ]);
    let recorded = Arc::new(Recorded::default());
    let context = Arc::new(TestCtx {
        recorded: recorded.clone(),
        seen_by_tool: Arc::default(),
    });
    let mut session = AgentLoop::new(recorded.clone())
        .with_model(MODEL)
        .with_max_turns(8)
        .with_max_tokens(1024)
        .test_session(
            util::single_tool_set::<Look, TestCtx>(),
            context.clone(),
            "test preamble",
            util::usage_ctx(),
            model,
        )
        .await;

    let turn = util::drive(&mut session, "look twice").await;

    assert!(turn.error.is_none());
    assert_eq!(*context.seen_by_tool.lock().unwrap(), [1, 2]);
    assert_eq!(
        *recorded.0.lock().unwrap(),
        [tokens(100, 10), tokens(200, 20), tokens(300, 30)],
        "each call once, and no total on top"
    );
}
