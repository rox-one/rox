//! Admission of the AI work of the routine runs every user gets free each
//! month.
//!
//! A run is marked when it begins (`scheduled_action_core::monthly_runs`), and
//! recording leaves what a marked run spends out of the owner's allowance. So
//! the allowance has no say in it here either, or a user who used it up in
//! chat could not start the runs they still have.
//! Past [`ai_usage_core::FREE_RUN_AI_USD`] a run is like any other work.

use std::sync::Arc;

use agent_attribution::context;
use ai_usage_core::AiFeature;
use rox_user_id::user_id::RoxUserIdStr;
use rox_uuid::Uuid;

use crate::bot_runs::current_session;
use crate::{AdmissionFuture, AiAdmissionService};

#[cfg(test)]
mod test;

/// Tells the runs whose AI is free. Object-safe, so hosts share one erased.
#[async_trait::async_trait]
pub trait FreeRuns: Send + Sync + 'static {
    /// Whether `run` is in progress and its next AI call is free.
    async fn is_free(&self, run: Uuid) -> Result<bool, rootcause::Report>;
}

/// Admits the AI of a free run, whether its agent session or its code asks,
/// and everything else with the admission it wraps.
pub struct FreeRunAdmission {
    allowance: Arc<dyn AiAdmissionService>,
    runs: Arc<dyn FreeRuns>,
}

impl FreeRunAdmission {
    /// Ask `runs` about a run's work and `allowance` about the rest.
    pub fn new(allowance: Arc<dyn AiAdmissionService>, runs: Arc<dyn FreeRuns>) -> Self {
        Self { allowance, runs }
    }
}

impl AiAdmissionService for FreeRunAdmission {
    fn admit<'a>(&'a self, user: &'a RoxUserIdStr<'_>, feature: AiFeature) -> AdmissionFuture<'a> {
        // Read here, not in the future, which may be polled in another task.
        // A run's id is its agent session's id, and the code its agent runs
        // calls with the session's credential.
        let run = context::current_routine_run()
            .map(|run| run.run_id)
            .or_else(current_session)
            .or_else(context::current_session);
        let Some(run) = run else {
            return self.allowance.admit(user, feature);
        };
        Box::pin(async move {
            match self.runs.is_free(run).await {
                Ok(true) => return Ok(()),
                Ok(false) => {}
                // The allowance still answers for it, as for any other work.
                Err(error) => {
                    tracing::error!(?error, %run, "could not tell whether a run's AI is free");
                }
            }
            self.allowance.admit(user, feature).await
        })
    }
}
