//! The computers bots have open, in Postgres.
//!
//! A row is written before its computer is turned on, with what the owner's
//! daily limit sets aside for it, so none runs that nobody pays for. Nothing
//! that opens a computer is stored: only its host's id.

use ai_usage_core::RoutineUsage;
use bot_id::BotId;
use chrono::{DateTime, TimeDelta, Utc};
use rootcause::Report;
use rox_user_id::user_id::RoxUserIdStr;
use sqlx::PgPool;
use uuid::Uuid;

#[cfg(test)]
mod test;

/// How long a row whose computer never came on is kept.
const RESERVATION_KEPT: TimeDelta = TimeDelta::minutes(10);

/// How long a finished computer is kept.
const FINISHED_KEPT: TimeDelta = TimeDelta::days(1);

/// Bots' computers.
#[derive(Clone)]
pub struct PgComputerSessions {
    pool: PgPool,
}

/// A computer about to be turned on.
#[derive(Clone, Copy, Debug)]
pub struct NewComputer<'a> {
    /// The bot.
    pub bot: BotId,
    /// Its owner, who pays.
    pub owner: &'a RoxUserIdStr<'static>,
    /// The agent session that wants it.
    pub agent_session: Uuid,
    /// The run that session carries out, when the daily limit admitted it.
    pub run: Option<RoutineUsage>,
    /// What an hour costs, in micro-dollars.
    pub price_per_hour_micros: i64,
}

/// A computer that is on.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct OpenComputer {
    /// Its id.
    pub id: Uuid,
    /// Its host's id.
    pub host_id: String,
    /// The bot it belongs to.
    pub bot: BotId,
    /// The agent session that turned it on.
    pub agent_session: Uuid,
    /// What an hour costs, in micro-dollars.
    pub price_per_hour_micros: i64,
    /// What the daily limit set aside for it.
    pub reserved_micros: i64,
    /// How much of its time is recorded already.
    pub charged_secs: i64,
    /// When it was turned on.
    pub opened_at: DateTime<Utc>,
    /// When the bot used it last.
    pub last_used_at: DateTime<Utc>,
    /// Since when its owner has it.
    pub taken_at: Option<DateTime<Utc>>,
    /// Whether they are giving it back right now.
    pub handing_back: bool,
}

fn storage(error: sqlx::Error) -> Report {
    rootcause::report!(error).into_dynamic()
}

impl PgComputerSessions {
    /// Computers stored in `pool`, which must be the primary.
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// Write the row of a computer about to be turned on. The daily limit
    /// admits it next. `None` while the bot has another one: calls made
    /// together turn on one between them.
    pub async fn announce(&self, computer: NewComputer<'_>) -> Result<Option<Uuid>, Report> {
        let id = rox_uuid::generate_uuid_v7();
        let announced = sqlx::query!(
            r#"
            INSERT INTO bot_computer_sessions (
                id, bot_id, user_id, agent_session_id, run_id, routine_id, routine_root_id,
                price_per_hour_micros
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            ON CONFLICT (bot_id) WHERE closed_at IS NULL DO NOTHING
            "#,
            id,
            computer.bot.as_uuid(),
            computer.owner.as_ref(),
            computer.agent_session,
            computer.run.and_then(|run| run.run_id),
            computer.run.map(|run| run.routine_id),
            computer.run.map(|run| run.root_id),
            computer.price_per_hour_micros,
        )
        .execute(&self.pool)
        .await
        .map_err(storage)?;
        Ok((announced.rows_affected() == 1).then_some(id))
    }

    /// Give the announced computer `id` its host's id, from when its time
    /// counts; whether it was still waiting for one.
    pub async fn opened(&self, id: Uuid, host_id: &str) -> Result<bool, Report> {
        let opened = sqlx::query!(
            r#"
            UPDATE bot_computer_sessions
            SET host_id = $2, opened_at = now(), last_used_at = now()
            WHERE id = $1 AND host_id IS NULL AND closed_at IS NULL
            "#,
            id,
            host_id,
        )
        .execute(&self.pool)
        .await
        .map_err(storage)?;
        Ok(opened.rows_affected() == 1)
    }

    /// Forget a computer that didn't come on, and what was set aside for it.
    pub async fn forget_unopened(&self, id: Uuid) -> Result<(), Report> {
        sqlx::query!(
            "DELETE FROM bot_computer_sessions WHERE id = $1 AND host_id IS NULL",
            id,
        )
        .execute(&self.pool)
        .await
        .map_err(storage)?;
        Ok(())
    }

    /// The computer `bot` has on.
    pub async fn open_of(&self, bot: BotId) -> Result<Option<OpenComputer>, Report> {
        sqlx::query_as!(
            OpenComputer,
            r#"
            SELECT id, host_id AS "host_id!", bot_id AS "bot: BotId",
                   agent_session_id AS agent_session, price_per_hour_micros,
                   COALESCE(reserved_micros, 0) AS "reserved_micros!",
                   charged_secs, opened_at, last_used_at, taken_at, handing_back
            FROM bot_computer_sessions
            WHERE bot_id = $1 AND closed_at IS NULL AND host_id IS NOT NULL
            "#,
            bot.as_uuid(),
        )
        .fetch_optional(&self.pool)
        .await
        .map_err(storage)
    }

    /// Every computer that is on. There are as many as the host lets run at
    /// once, which its plan keeps to tens.
    pub async fn all_open(&self) -> Result<Vec<OpenComputer>, Report> {
        sqlx::query_as!(
            OpenComputer,
            r#"
            SELECT id, host_id AS "host_id!", bot_id AS "bot: BotId",
                   agent_session_id AS agent_session, price_per_hour_micros,
                   COALESCE(reserved_micros, 0) AS "reserved_micros!",
                   charged_secs, opened_at, last_used_at, taken_at, handing_back
            FROM bot_computer_sessions
            WHERE closed_at IS NULL AND host_id IS NOT NULL
            ORDER BY id
            "#,
        )
        .fetch_all(&self.pool)
        .await
        .map_err(storage)
    }

    /// Those turned off whose time isn't all recorded.
    pub async fn unpaid(&self) -> Result<Vec<Uuid>, Report> {
        sqlx::query_scalar!(
            r#"
            SELECT id FROM bot_computer_sessions
            WHERE closed_at IS NOT NULL AND finished_at IS NULL
            ORDER BY id
            "#,
        )
        .fetch_all(&self.pool)
        .await
        .map_err(storage)
    }

    /// Whether computer `id` of `bot` ever was: on or already off.
    pub async fn exists(&self, bot: BotId, id: Uuid) -> Result<bool, Report> {
        sqlx::query_scalar!(
            r#"
            SELECT EXISTS (
                SELECT 1 FROM bot_computer_sessions WHERE id = $1 AND bot_id = $2
            ) AS "exists!"
            "#,
            id,
            bot.as_uuid(),
        )
        .fetch_one(&self.pool)
        .await
        .map_err(storage)
    }

    /// The bot is about to use its computer: how many turns its owner had
    /// before. `None` when it is off or its owner has it.
    pub async fn use_by_bot(&self, id: Uuid) -> Result<Option<i32>, Report> {
        sqlx::query_scalar!(
            r#"
            UPDATE bot_computer_sessions SET last_used_at = now()
            WHERE id = $1 AND closed_at IS NULL AND taken_at IS NULL
            RETURNING turns
            "#,
            id,
        )
        .fetch_optional(&self.pool)
        .await
        .map_err(storage)
    }

    /// Whether the bot had computer `id` to itself since its owner had had
    /// `turns` turns at it.
    pub async fn was_the_bots(&self, id: Uuid, turns: i32) -> Result<bool, Report> {
        sqlx::query_scalar!(
            r#"
            SELECT EXISTS (
                SELECT 1 FROM bot_computer_sessions
                WHERE id = $1 AND turns = $2 AND closed_at IS NULL AND taken_at IS NULL
            ) AS "was!"
            "#,
            id,
            turns,
        )
        .fetch_one(&self.pool)
        .await
        .map_err(storage)
    }

    /// The owner takes it over; whether it is on. Safe to repeat.
    pub async fn take(&self, id: Uuid) -> Result<bool, Report> {
        let taken = sqlx::query!(
            r#"
            UPDATE bot_computer_sessions
            SET taken_at = COALESCE(taken_at, now()), handing_back = FALSE,
                turns = turns + CASE WHEN taken_at IS NULL THEN 1 ELSE 0 END
            WHERE id = $1 AND closed_at IS NULL
            "#,
            id,
        )
        .execute(&self.pool)
        .await
        .map_err(storage)?;
        Ok(taken.rows_affected() == 1)
    }

    /// The owner starts to give it back; whether they had it. From now on
    /// nobody gets control of it, unless [`Self::take`] comes in between.
    pub async fn start_giving_back(&self, id: Uuid) -> Result<bool, Report> {
        let started = sqlx::query!(
            r#"
            UPDATE bot_computer_sessions SET handing_back = TRUE
            WHERE id = $1 AND closed_at IS NULL AND taken_at IS NOT NULL
            "#,
            id,
        )
        .execute(&self.pool)
        .await
        .map_err(storage)?;
        Ok(started.rows_affected() == 1)
    }

    /// It is the bot's again; `false` when nobody was giving it back any more.
    pub async fn give_back(&self, id: Uuid) -> Result<bool, Report> {
        let given = sqlx::query!(
            r#"
            UPDATE bot_computer_sessions
            SET taken_at = NULL, handing_back = FALSE, last_used_at = now()
            WHERE id = $1 AND closed_at IS NULL AND handing_back
            "#,
            id,
        )
        .execute(&self.pool)
        .await
        .map_err(storage)?;
        Ok(given.rows_affected() == 1)
    }

    /// It is off: its time ends now. Safe to repeat.
    pub async fn closed(&self, id: Uuid) -> Result<(), Report> {
        sqlx::query!(
            r#"
            UPDATE bot_computer_sessions SET closed_at = now()
            WHERE id = $1 AND closed_at IS NULL
            "#,
            id,
        )
        .execute(&self.pool)
        .await
        .map_err(storage)?;
        Ok(())
    }

    /// Remove computers that never came on and those finished long ago.
    pub async fn sweep(&self, now: DateTime<Utc>) -> Result<(), Report> {
        sqlx::query!(
            r#"
            DELETE FROM bot_computer_sessions
            WHERE (host_id IS NULL AND opened_at < $1) OR finished_at < $2
            "#,
            now - RESERVATION_KEPT,
            now - FINISHED_KEPT,
        )
        .execute(&self.pool)
        .await
        .map_err(storage)?;
        Ok(())
    }
}
