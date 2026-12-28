//! The free runs, as `scheduled_action_run` marks them.

use ai_usage_core::FREE_RUN_AI_USD;
use rox_uuid::Uuid;
use sqlx::PgPool;

use crate::free_runs::FreeRuns;

/// Postgres-backed [`FreeRuns`].
#[derive(Clone)]
pub struct PgFreeRuns {
    pool: PgPool,
}

impl PgFreeRuns {
    /// Read runs in `pool`.
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[async_trait::async_trait]
impl FreeRuns for PgFreeRuns {
    async fn is_free(&self, run: Uuid) -> Result<bool, rootcause::Report> {
        // Talk in a run's session while it waits for its owner is a
        // conversation, not the run's work.
        let free = sqlx::query_scalar!(
            r#"
            SELECT free_ai AND free_ai_spent_usd < $2 AS "free!"
            FROM scheduled_action_run
            WHERE run_id = $1 AND status = 'running'
            "#,
            run,
            FREE_RUN_AI_USD,
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(free.unwrap_or(false))
    }
}
