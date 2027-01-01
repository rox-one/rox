//! Which personal bots bring their owners proposals, when and which, in
//! `bot_background_initiative`, and what waits for their next look, in
//! `bot_initiative_signal`. What came of it is in [`answers`] and [`questions`].

use anyhow::Result;
use bot_id::BotId;
use chrono::{DateTime, NaiveDate, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use scheduled_action_core::initiative::settings::{InitiativePlan, ProposalKind};
use scheduled_action_core::initiative::signals::{Signal, SignalStore};
use scheduled_action_core::initiative::{Initiative, InitiativeBot, InitiativeStore};
use sqlx::PgPool;

mod answers;
mod questions;
#[cfg(test)]
mod test;

/// A plan as stored.
struct PlanRow {
    on_schedule: bool,
    on_events: bool,
    kinds: Vec<String>,
    from_hour: i16,
    until_hour: i16,
    weekends: bool,
    event_looks_a_day: i16,
}

impl From<PlanRow> for InitiativePlan {
    fn from(row: PlanRow) -> Self {
        // The server checks a plan before it stores one, so each fits.
        let small = |number: i16| u8::try_from(number).unwrap_or(0);
        Self {
            on_schedule: row.on_schedule,
            on_events: row.on_events,
            // A newer release may have stored a kind this one doesn't know.
            kinds: row
                .kinds
                .iter()
                .filter_map(|kind| kind.parse::<ProposalKind>().ok())
                .collect(),
            from_hour: small(row.from_hour),
            until_hour: small(row.until_hour),
            weekends: row.weekends,
            event_looks_a_day: small(row.event_looks_a_day),
        }
    }
}

/// Postgres-backed [`InitiativeStore`] and [`SignalStore`].
#[derive(Clone)]
pub struct PgInitiatives {
    pool: PgPool,
}

impl PgInitiatives {
    /// Keep them in `pool`.
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// What `bot` last proposed to its owner on its own.
    pub async fn last_proposal(&self, bot: BotId) -> Result<Option<String>> {
        let kept = sqlx::query_scalar!(
            "SELECT last_proposal FROM bot_background_initiative WHERE bot_id = $1",
            bot.as_uuid(),
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(kept.flatten())
    }

    /// Whether `bot` is a personal bot of `owner`.
    async fn is_theirs(&self, owner: &RoxUserIdStr<'static>, bot: BotId) -> Result<bool> {
        Ok(sqlx::query_scalar!(
            r#"
            SELECT EXISTS (
                SELECT 1 FROM bots
                WHERE id = $1 AND owner_user_id = $2 AND personal AND deleted_at IS NULL
            ) AS "theirs!"
            "#,
            bot.as_uuid(),
            owner.as_ref(),
        )
        .fetch_one(&self.pool)
        .await?)
    }

    /// Forget a deleted bot's initiative, what it proposed and asked, the answers, its
    /// looks and what waited for it.
    pub async fn delete_for_bot(&self, bot: BotId) -> Result<()> {
        sqlx::query!(
            r#"
            WITH waiting AS (DELETE FROM bot_initiative_signal WHERE bot_id = $1),
                 brought AS (DELETE FROM bot_initiative_proposal WHERE bot_id = $1),
                 refused AS (DELETE FROM bot_initiative_refusal WHERE bot_id = $1),
                 looks AS (DELETE FROM bot_initiative_look WHERE bot_id = $1),
                 -- What was asked isn't asked again, so the topic stays.
                 asked AS (
                     UPDATE bot_initiative_question
                     SET bot_id = NULL, question = '', options = '{}',
                         state = CASE state WHEN 'open' THEN 'closed' ELSE state END
                     WHERE bot_id = $1
                 )
            DELETE FROM bot_background_initiative WHERE bot_id = $1
            "#,
            bot.as_uuid(),
        )
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}

#[async_trait::async_trait]
impl InitiativeStore for PgInitiatives {
    async fn get(&self, owner: &RoxUserIdStr<'static>, bot: BotId) -> Result<Option<Initiative>> {
        let row = sqlx::query!(
            r#"
            SELECT initiative.bot_id AS "set_for?",
                   COALESCE(initiative.enabled, FALSE) AS "enabled!",
                   COALESCE(initiative.on_schedule, FALSE) AS "on_schedule!",
                   COALESCE(initiative.on_events, FALSE) AS "on_events!",
                   COALESCE(initiative.kinds, '{}') AS "kinds!",
                   COALESCE(initiative.from_hour, 0::SMALLINT) AS "from_hour!",
                   COALESCE(initiative.until_hour, 0::SMALLINT) AS "until_hour!",
                   COALESCE(initiative.weekends, FALSE) AS "weekends!",
                   COALESCE(initiative.event_looks_a_day, 0::SMALLINT) AS "event_looks_a_day!",
                   initiative.last_day AS "last_day?",
                   initiative.last_proposed_at AS "last_proposed_at?"
            FROM bots AS bot
            LEFT JOIN bot_background_initiative AS initiative ON initiative.bot_id = bot.id
            WHERE bot.id = $1 AND bot.owner_user_id = $2 AND bot.personal
              AND bot.deleted_at IS NULL
            "#,
            bot.as_uuid(),
            owner.as_ref(),
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(row.map(|row| {
            // Its owner never set it: it is off, with the plan it starts with.
            if row.set_for.is_none() {
                return Initiative::default();
            }
            Initiative {
                enabled: row.enabled,
                unavailable: false,
                plan: PlanRow {
                    on_schedule: row.on_schedule,
                    on_events: row.on_events,
                    kinds: row.kinds,
                    from_hour: row.from_hour,
                    until_hour: row.until_hour,
                    weekends: row.weekends,
                    event_looks_a_day: row.event_looks_a_day,
                }
                .into(),
                last_day: row.last_day,
                last_proposed_at: row.last_proposed_at,
            }
        }))
    }

    async fn set(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
        enabled: bool,
        plan: &InitiativePlan,
    ) -> Result<Option<Initiative>> {
        let kinds: Vec<String> = plan
            .kinds
            .iter()
            .map(|kind| kind.as_ref().to_owned())
            .collect();
        let row = sqlx::query!(
            r#"
            WITH mine AS (
                SELECT id FROM bots
                WHERE id = $1 AND owner_user_id = $2 AND personal AND deleted_at IS NULL
            ), forgotten AS (
                DELETE FROM bot_initiative_signal
                WHERE NOT ($3 AND $5) AND bot_id IN (SELECT id FROM mine)
            )
            INSERT INTO bot_background_initiative (
                bot_id, enabled, on_schedule, on_events, kinds, from_hour, until_hour, weekends,
                event_looks_a_day
            )
            SELECT id, $3, $4, $5, $6, $7, $8, $9, $10 FROM mine
            ON CONFLICT (bot_id) DO UPDATE
            SET enabled = EXCLUDED.enabled, on_schedule = EXCLUDED.on_schedule,
                on_events = EXCLUDED.on_events, kinds = EXCLUDED.kinds,
                from_hour = EXCLUDED.from_hour, until_hour = EXCLUDED.until_hour,
                weekends = EXCLUDED.weekends, event_looks_a_day = EXCLUDED.event_looks_a_day,
                updated_at = now()
            RETURNING last_day, last_proposed_at
            "#,
            bot.as_uuid(),
            owner.as_ref(),
            enabled,
            plan.on_schedule,
            plan.on_events,
            &kinds,
            i16::from(plan.from_hour),
            i16::from(plan.until_hour),
            plan.weekends,
            i16::from(plan.event_looks_a_day),
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(row.map(|row| Initiative {
            enabled,
            unavailable: false,
            plan: plan.clone(),
            last_day: row.last_day,
            last_proposed_at: row.last_proposed_at,
        }))
    }

    async fn enabled(&self) -> Result<Vec<InitiativeBot>> {
        let rows = sqlx::query!(
            r#"
            SELECT bot.id, bot.owner_user_id AS "owner!", bot.name, agent.instructions,
                   initiative.on_schedule, initiative.on_events, initiative.kinds,
                   initiative.from_hour, initiative.until_hour, initiative.weekends,
                   initiative.event_looks_a_day, initiative.last_day, initiative.last_look_at,
                   initiative.recent_proposals
            FROM bot_background_initiative AS initiative
            JOIN bots AS bot ON bot.id = initiative.bot_id
            JOIN agent_configs AS agent ON agent.bot_id = bot.id
            WHERE initiative.enabled AND bot.personal AND bot.owner_user_id IS NOT NULL
              AND bot.deleted_at IS NULL AND bot.paused_at IS NULL
              AND NOT EXISTS (
                  SELECT 1 FROM account_user_links link JOIN accounts account ON account.id = link.account_id
                  WHERE account.status = 'closed'
                    AND (link.user_profile_id = bot.owner_user_id
                         OR link.rox_user_id = (SELECT p.rox_user_id FROM "User" p WHERE p.id = bot.owner_user_id))
              )
            ORDER BY bot.id
            "#,
        )
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter()
            .map(|row| {
                Ok(InitiativeBot {
                    bot_id: BotId::new_from_uuid(row.id),
                    owner: RoxUserIdStr::try_from(row.owner)?,
                    name: row.name,
                    instructions: row.instructions,
                    plan: PlanRow {
                        on_schedule: row.on_schedule,
                        on_events: row.on_events,
                        kinds: row.kinds,
                        from_hour: row.from_hour,
                        until_hour: row.until_hour,
                        weekends: row.weekends,
                        event_looks_a_day: row.event_looks_a_day,
                    }
                    .into(),
                    last_day: row.last_day,
                    last_look_at: row.last_look_at,
                    recent_proposals: row.recent_proposals,
                })
            })
            .collect()
    }

    async fn take_day(&self, bot: BotId, day: NaiveDate, now: DateTime<Utc>) -> Result<bool> {
        let taken = sqlx::query!(
            r#"
            UPDATE bot_background_initiative AS initiative
            SET last_day = $2, last_look_at = $3
            FROM bots AS bot
            WHERE initiative.bot_id = $1 AND bot.id = initiative.bot_id
              AND initiative.enabled AND bot.deleted_at IS NULL AND bot.paused_at IS NULL
              AND (initiative.last_day IS NULL OR initiative.last_day < $2)
              AND NOT EXISTS (
                  SELECT 1 FROM account_user_links link JOIN accounts account ON account.id = link.account_id
                  WHERE account.status = 'closed'
                    AND (link.user_profile_id = bot.owner_user_id
                         OR link.rox_user_id = (SELECT p.rox_user_id FROM "User" p WHERE p.id = bot.owner_user_id))
              )
            "#,
            bot.as_uuid(),
            day,
            now,
        )
        .execute(&self.pool)
        .await?;
        Ok(taken.rows_affected() > 0)
    }

    async fn take_event_look(
        &self,
        bot: BotId,
        day: NaiveDate,
        most: u8,
        rested: DateTime<Utc>,
        now: DateTime<Utc>,
    ) -> Result<bool> {
        let taken = sqlx::query!(
            r#"
            UPDATE bot_background_initiative AS initiative
            SET event_day = $2, last_look_at = $5,
                event_looks = CASE WHEN initiative.event_day = $2
                                   THEN initiative.event_looks + 1 ELSE 1 END
            FROM bots AS bot
            WHERE initiative.bot_id = $1 AND bot.id = initiative.bot_id
              AND initiative.enabled AND initiative.on_events
              AND bot.deleted_at IS NULL AND bot.paused_at IS NULL
              AND (initiative.event_day IS DISTINCT FROM $2 OR initiative.event_looks < $3)
              AND (initiative.last_look_at IS NULL OR initiative.last_look_at <= $4)
              AND NOT EXISTS (
                  SELECT 1 FROM account_user_links link JOIN accounts account ON account.id = link.account_id
                  WHERE account.status = 'closed'
                    AND (link.user_profile_id = bot.owner_user_id
                         OR link.rox_user_id = (SELECT p.rox_user_id FROM "User" p WHERE p.id = bot.owner_user_id))
              )
            "#,
            bot.as_uuid(),
            day,
            i16::from(most),
            rested,
            now,
        )
        .execute(&self.pool)
        .await?;
        Ok(taken.rows_affected() > 0)
    }

    async fn is_on(&self, bot: BotId) -> Result<bool> {
        Ok(sqlx::query_scalar!(
            r#"
            SELECT EXISTS (
                SELECT 1
                FROM bot_background_initiative AS initiative
                JOIN bots AS bot ON bot.id = initiative.bot_id
                WHERE initiative.bot_id = $1 AND initiative.enabled
                  AND bot.deleted_at IS NULL AND bot.paused_at IS NULL
                  AND NOT EXISTS (
                      SELECT 1 FROM account_user_links link JOIN accounts account ON account.id = link.account_id
                      WHERE account.status = 'closed'
                        AND (link.user_profile_id = bot.owner_user_id
                             OR link.rox_user_id = (SELECT p.rox_user_id FROM "User" p WHERE p.id = bot.owner_user_id))
                  )
            ) AS "on!"
            "#,
            bot.as_uuid(),
        )
        .fetch_one(&self.pool)
        .await?)
    }
}

/// A signal as stored.
struct SignalRow {
    kind: String,
    entity_type: String,
    entity_id: String,
    first_at: DateTime<Utc>,
    at: DateTime<Utc>,
}

/// The signals this release knows, the latest first.
fn signals(rows: Vec<SignalRow>) -> Vec<Signal> {
    let mut signals: Vec<Signal> = rows
        .into_iter()
        .filter_map(|row| {
            Some(Signal {
                kind: row.kind.parse().ok()?,
                entity_type: row.entity_type,
                entity_id: row.entity_id,
                first_at: row.first_at,
                at: row.at,
            })
        })
        .collect();
    signals.sort_by_key(|signal| std::cmp::Reverse(signal.at));
    signals
}

#[async_trait::async_trait]
impl SignalStore for PgInitiatives {
    async fn add(&self, owners: &[RoxUserIdStr<'static>], signal: &Signal) -> Result<u64> {
        let owners: Vec<String> = owners
            .iter()
            .map(|owner| owner.as_ref().to_owned())
            .collect();
        let added = sqlx::query!(
            r#"
            INSERT INTO bot_initiative_signal (bot_id, kind, entity_type, entity_id, first_at, at)
            SELECT bot.id, $2, $3, $4, $5, $6
            FROM bots AS bot
            JOIN bot_background_initiative AS initiative ON initiative.bot_id = bot.id
            WHERE bot.owner_user_id = ANY($1) AND bot.personal
              AND bot.deleted_at IS NULL AND bot.paused_at IS NULL
              AND initiative.enabled AND initiative.on_events
              AND (initiative.last_look_at IS NULL OR initiative.last_look_at < $6)
            ON CONFLICT (bot_id, kind, entity_type, entity_id) DO UPDATE
            SET first_at = LEAST(bot_initiative_signal.first_at, EXCLUDED.first_at),
                at = GREATEST(bot_initiative_signal.at, EXCLUDED.at)
            "#,
            &owners,
            signal.kind.as_ref(),
            signal.entity_type,
            signal.entity_id,
            signal.first_at,
            signal.at,
        )
        .execute(&self.pool)
        .await?;
        Ok(added.rows_affected())
    }

    async fn waiting(&self, bot: BotId) -> Result<Vec<Signal>> {
        let rows = sqlx::query_as!(
            SignalRow,
            r#"
            SELECT kind, entity_type, entity_id, first_at, at
            FROM bot_initiative_signal WHERE bot_id = $1
            "#,
            bot.as_uuid(),
        )
        .fetch_all(&self.pool)
        .await?;
        Ok(signals(rows))
    }

    async fn take(&self, bot: BotId, until: DateTime<Utc>) -> Result<Vec<Signal>> {
        let rows = sqlx::query_as!(
            SignalRow,
            r#"
            DELETE FROM bot_initiative_signal WHERE bot_id = $1 AND at <= $2
            RETURNING kind, entity_type, entity_id, first_at, at
            "#,
            bot.as_uuid(),
            until,
        )
        .fetch_all(&self.pool)
        .await?;
        Ok(signals(rows))
    }

    async fn forget_before(&self, then: DateTime<Utc>) -> Result<()> {
        sqlx::query!("DELETE FROM bot_initiative_signal WHERE at < $1", then)
            .execute(&self.pool)
            .await?;
        Ok(())
    }
}
