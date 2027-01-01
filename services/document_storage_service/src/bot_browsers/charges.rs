//! Charging browser time to the bots that used it.
//!
//! Time is recorded in `ai_usage` as the bot's background work, in the same
//! transaction that notes how much of the browser is charged, so no second is
//! charged twice or lost, whichever instance gets there first.

use ai_usage_core::{BROWSER_TIME, RoutineUsage};
use anyhow::Context;
use bot_id::BotId;
use rox_user_id::user_id::RoxUserIdStr;
use sqlx::PgPool;

use crate::bot_machines::{MachineTime, cost_micros, record_time};

/// Charge a browser of `bot` for having run `to_secs`, less what it was charged
/// before. Safe to repeat.
pub(super) async fn charge_until(
    db: &PgPool,
    bot: BotId,
    browser_session: &str,
    to_secs: u64,
) -> anyhow::Result<()> {
    let to_secs = i64::try_from(to_secs).context("a browser ran for ever")?;
    let mut tx = db.begin().await?;
    let browser = sqlx::query!(
        r#"
        SELECT id, user_id, agent_session_id, run_id, routine_id, routine_root_id,
               price_per_hour_micros, charged_secs, charged_micros
        FROM bot_browser_sessions
        WHERE bot_id = $1 AND browser_session_id = $2
        FOR UPDATE
        "#,
        bot.as_uuid(),
        browser_session,
    )
    .fetch_optional(&mut *tx)
    .await?
    .context("no such browser to charge")?;
    if to_secs <= browser.charged_secs {
        return Ok(());
    }

    let total_micros = cost_micros(to_secs, browser.price_per_hour_micros);
    let micros = u64::try_from(total_micros - browser.charged_micros).unwrap_or(0);
    if micros > 0 {
        let owner = RoxUserIdStr::try_from(browser.user_id)
            .map_err(|_| anyhow::anyhow!("a browser's owner is not a user"))?;
        let time = MachineTime {
            model: BROWSER_TIME,
            owner,
            bot,
            agent_session: browser.agent_session_id,
            routine: browser.routine_id.zip(browser.routine_root_id).map(
                |(routine_id, root_id)| RoutineUsage {
                    routine_id,
                    root_id,
                    run_id: browser.run_id,
                    step: None,
                },
            ),
            micros,
        };
        record_time(&mut tx, time).await?;
    }
    sqlx::query!(
        r#"
        UPDATE bot_browser_sessions SET charged_secs = $2, charged_micros = $3
        WHERE id = $1
        "#,
        browser.id,
        to_secs,
        total_micros,
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}
