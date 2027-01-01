//! Charging computer time to the bots that used it, as browser time is.

use ai_usage_core::{COMPUTER_TIME, RoutineUsage};
use bot_id::BotId;
use bots_outbound::computer_sessions::OpenComputer;
use chrono::{DateTime, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use sqlx::PgPool;
use uuid::Uuid;

use super::service::LONGEST_AT_THE_HOST;
use crate::bot_machines::{MachineTime, cost_micros, record_time};

/// How much time a computer that is on gathers before it is charged, so that a
/// long one doesn't fill the owner's usage with tiny entries.
const CHARGED_EVERY_SECS: i64 = 10 * 60;

/// Whether `computer`, which is on, has gathered enough time to charge.
pub(super) fn is_due(computer: &OpenComputer, now: DateTime<Utc>) -> bool {
    (now - computer.opened_at).num_seconds() - computer.charged_secs >= CHARGED_EVERY_SECS
}

/// Record the time of computer `id` that isn't recorded yet, and finish it when
/// it is off. Safe to repeat, and from several instances at once.
pub(super) async fn charge(db: &PgPool, id: Uuid) -> anyhow::Result<()> {
    let mut tx = db.begin().await?;
    let computer = sqlx::query!(
        r#"
        SELECT bot_id AS "bot: BotId", user_id, agent_session_id, run_id, routine_id,
               routine_root_id, price_per_hour_micros, charged_secs, charged_micros,
               closed_at IS NOT NULL AS "is_off!",
               CEIL(EXTRACT(EPOCH FROM COALESCE(closed_at, now()) - opened_at))::bigint AS "secs!"
        FROM bot_computer_sessions
        WHERE id = $1 AND host_id IS NOT NULL AND finished_at IS NULL
        FOR UPDATE
        "#,
        id,
    )
    .fetch_optional(&mut *tx)
    .await?;
    let Some(computer) = computer else {
        return Ok(());
    };
    // It was off by then, whenever we noticed.
    let secs = computer.secs.min(LONGEST_AT_THE_HOST.num_seconds());
    if !computer.is_off && secs - computer.charged_secs < CHARGED_EVERY_SECS {
        return Ok(());
    }

    let secs = secs.max(computer.charged_secs);
    let total_micros = cost_micros(secs, computer.price_per_hour_micros);
    let micros = u64::try_from(total_micros - computer.charged_micros).unwrap_or(0);
    if micros > 0 {
        let owner = RoxUserIdStr::try_from(computer.user_id)
            .map_err(|_| anyhow::anyhow!("a computer's owner is not a user"))?;
        let routine = computer.routine_id.zip(computer.routine_root_id);
        let time = MachineTime {
            model: COMPUTER_TIME,
            owner,
            bot: computer.bot,
            agent_session: computer.agent_session_id,
            routine: routine.map(|(routine_id, root_id)| RoutineUsage {
                routine_id,
                root_id,
                run_id: computer.run_id,
                step: None,
            }),
            micros,
        };
        record_time(&mut tx, time).await?;
    }
    sqlx::query!(
        r#"
        UPDATE bot_computer_sessions
        SET charged_secs = $2, charged_micros = $3,
            finished_at = CASE WHEN closed_at IS NULL THEN NULL ELSE now() END
        WHERE id = $1
        "#,
        id,
        secs,
        total_micros.max(computer.charged_micros),
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}
