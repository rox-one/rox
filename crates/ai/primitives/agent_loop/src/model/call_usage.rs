//! Records what a turn's model calls used as each one ends.
//!
//! A turn can hold many calls with slow tools between them. Whoever bounds its
//! spend (a free routine run, a daily limit) must see each call when it ends,
//! and a turn that is stopped never reports a total at all.

use std::sync::{Arc, Mutex, PoisonError};

use ai_usage_core::{UsageContext, UsageRecorder};
use rig_agent::agent::{AgentHook, HookContext, ModelTurnAction, ModelTurnFinished};
use rig_core::completion::Usage;

use super::metering::WireProtocol;
use super::usage_amount::usage_amount;

#[cfg(test)]
mod test;

/// Records one turn's calls. Clones share what is recorded so far.
#[derive(Clone)]
pub(super) struct CallUsage {
    recorder: Arc<dyn UsageRecorder>,
    context: UsageContext,
    model: String,
    protocol: WireProtocol,
    /// The calls recorded so far, added up. `None` before the first.
    recorded: Arc<Mutex<Option<Usage>>>,
}

impl CallUsage {
    pub(super) fn new(
        recorder: Arc<dyn UsageRecorder>,
        context: UsageContext,
        model: String,
        protocol: WireProtocol,
    ) -> Self {
        Self {
            recorder,
            context,
            model,
            protocol,
            recorded: Arc::default(),
        }
    }

    fn record(&self, usage: &Usage) {
        self.recorder.record(
            self.context
                .clone()
                .into_event(self.model.clone(), usage_amount(self.protocol, usage)),
        );
    }

    /// Record a call that ended. One that reported nothing waits for the total.
    fn call_ended(&self, usage: Usage) {
        if !usage.has_values() {
            return;
        }
        self.record(&usage);
        let mut recorded = self.recorded.lock().unwrap_or_else(PoisonError::into_inner);
        *recorded = Some(recorded.unwrap_or_default() + usage);
    }

    /// Record what the turn's `total` holds beyond the calls recorded as they
    /// ended: a call whose reply was thrown away ends without telling so.
    pub(super) fn turn_ended(&self, total: Usage) {
        let recorded = *self.recorded.lock().unwrap_or_else(PoisonError::into_inner);
        match recorded {
            None => self.record(&total),
            Some(recorded) => {
                let rest = rest(total, recorded);
                if rest.has_values() {
                    self.record(&rest);
                }
            }
        }
    }
}

impl AgentHook for CallUsage {
    async fn on_model_turn_finished(
        &self,
        _ctx: &HookContext,
        event: ModelTurnFinished<'_>,
    ) -> ModelTurnAction {
        self.call_ended(event.usage);
        ModelTurnAction::Continue
    }
}

/// `total` without `recorded`, never below zero: a provider that reports a
/// smaller total than its calls has nothing left to record.
fn rest(total: Usage, recorded: Usage) -> Usage {
    Usage {
        input_tokens: total.input_tokens.saturating_sub(recorded.input_tokens),
        output_tokens: total.output_tokens.saturating_sub(recorded.output_tokens),
        total_tokens: total.total_tokens.saturating_sub(recorded.total_tokens),
        cached_input_tokens: total
            .cached_input_tokens
            .saturating_sub(recorded.cached_input_tokens),
        cache_creation_input_tokens: total
            .cache_creation_input_tokens
            .saturating_sub(recorded.cache_creation_input_tokens),
        tool_use_prompt_tokens: total
            .tool_use_prompt_tokens
            .saturating_sub(recorded.tool_use_prompt_tokens),
        reasoning_tokens: total
            .reasoning_tokens
            .saturating_sub(recorded.reasoning_tokens),
    }
}
