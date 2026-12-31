//! What the request being handled acts for, for the AI usage it records.

use std::sync::Arc;

use agent_attribution::context;
use ai_usage_core::{RequestAttribution, RoutineUsage, UsageRecorder};

#[cfg(test)]
mod test;

/// The agent session and the routine run the request's credential proves.
/// Empty outside a request, and in a task that didn't carry its context.
pub fn current() -> RequestAttribution {
    RequestAttribution {
        agent_session_id: context::current_session(),
        routine: context::current_routine_run().map(|run| RoutineUsage {
            routine_id: run.routine_id,
            root_id: run.root_id,
            run_id: Some(run.run_id),
            step: run.step,
        }),
    }
}

/// Record what a request spends as its session's and its routine run's.
/// Admission lets a free run's request past the allowance by the same
/// context, so a recorder without this would leave that AI without a bound.
/// Wrapping twice changes nothing.
pub fn attributed(recorder: Arc<dyn UsageRecorder>) -> Arc<dyn UsageRecorder> {
    ai_usage_core::for_requests(recorder, current)
}
