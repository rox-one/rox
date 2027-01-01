//! What a person or a team consumed lately.

#[cfg(test)]
mod test;

use ai_usage_core::MACHINE_TIMES;
use chrono::{DateTime, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use team_usage_core::ports::{ReadReportError, RecentConsumptionRepo};
use team_usage_core::recent::{
    MemberRecentConsumption, RecentAmount, RecentPeriod, RecentSlice, RecentStep, TeamRecentRows,
};
use team_usage_core::report::{ConsumedResource, Consumption, MemberSeat};
use uuid::Uuid;

use super::consumption::{person, read_error};
use super::{PgTeamUsageRepo, count};

/// The unit `date_trunc` cuts a call's time to.
fn unit(period: RecentPeriod) -> &'static str {
    match period.window().step() {
        RecentStep::Hour => "hour",
        RecentStep::Day => "day",
    }
}

/// One group of the grouping sets: a step, a resource or a person.
struct GroupRow {
    user_id: Option<String>,
    current: bool,
    start: Option<DateTime<Utc>>,
    feature: Option<String>,
    model: Option<String>,
    calls: i64,
    input_tokens: i64,
    output_tokens: i64,
    cached_tokens: i64,
    audio_ms: i64,
    nano_usd: i64,
    browser_nano_usd: i64,
    unpriced_calls: i64,
    own_key_calls: i64,
}

enum Group {
    Amount(RecentAmount),
    Member(MemberRecentConsumption),
}

impl TryFrom<GroupRow> for Group {
    type Error = sqlx::Error;

    fn try_from(row: GroupRow) -> Result<Self, Self::Error> {
        let used = Consumption {
            calls: count(row.calls)?,
            input_tokens: count(row.input_tokens)?,
            output_tokens: count(row.output_tokens)?,
            cached_tokens: count(row.cached_tokens)?,
            audio_ms: count(row.audio_ms)?,
            cost_nano_usd: count(row.nano_usd)?,
            browser_cost_nano_usd: count(row.browser_nano_usd)?,
            unpriced_calls: count(row.unpriced_calls)?,
            own_key_calls: count(row.own_key_calls)?,
        };
        let slice = match (row.user_id, row.start, row.feature, row.model) {
            (Some(user_id), ..) => {
                return Ok(Self::Member(MemberRecentConsumption {
                    user_id: person(&user_id)?,
                    seat: if row.current {
                        MemberSeat::Current
                    } else {
                        MemberSeat::Former
                    },
                    used,
                }));
            }
            (None, Some(start), ..) => RecentSlice::Step(start),
            (None, None, Some(feature), Some(model)) => {
                RecentSlice::Resource(ConsumedResource { feature, model })
            }
            _ => return Err(sqlx::Error::RowNotFound),
        };
        Ok(Self::Amount(RecentAmount { slice, used }))
    }
}

impl PgTeamUsageRepo {
    async fn read_own(
        &self,
        user_id: &str,
        period: RecentPeriod,
    ) -> Result<Vec<RecentAmount>, sqlx::Error> {
        // All of a person's calls in the window are added up, so a read that
        // takes too long gives its connection back.
        let mut transaction = self.pool.begin().await?;
        sqlx::query!("SET LOCAL statement_timeout = '15s'")
            .execute(&mut *transaction)
            .await?;
        // With statistics that lag behind the table, a plan made for the exact
        // window takes the index on the time alone and reads everyone's calls.
        // The plan made without the values starts from the person.
        sqlx::query!("SET LOCAL plan_cache_mode = 'force_generic_plan'")
            .execute(&mut *transaction)
            .await?;
        // One range of an `ai_usage` index on (user_id, created_at). Every call
        // is rounded to a billionth of a dollar before adding up, so both
        // groupings give the same total.
        let rows = sqlx::query_as!(
            GroupRow,
            r#"
            WITH call AS (
                SELECT usage.feature, usage.model,
                       date_trunc($4, usage.created_at, 'UTC') as start,
                       usage.input_tokens, usage.output_tokens,
                       usage.cache_read_input_tokens + usage.cache_write_input_tokens
                           as cached_tokens,
                       ROUND(usage.audio_seconds * 1000)::bigint as audio_ms,
                       usage.model = ANY($5) as browser,
                       usage.agent_api_key_id IS NOT NULL as own_key,
                       ROUND(usage.total::float8 * 1000000000)::bigint as nano_usd
                FROM ai_usage usage
                WHERE usage.user_id = $1
                  AND usage.created_at >= $2
                  AND usage.created_at < $3
            )
            SELECT
                NULL::text as user_id,
                TRUE as "current!",
                call.start as "start?",
                call.feature as "feature?",
                call.model as "model?",
                COUNT(*) FILTER (WHERE NOT browser) as "calls!",
                SUM(input_tokens)::bigint as "input_tokens!",
                SUM(output_tokens)::bigint as "output_tokens!",
                SUM(cached_tokens)::bigint as "cached_tokens!",
                COALESCE(SUM(audio_ms), 0)::bigint as "audio_ms!",
                COALESCE(SUM(nano_usd) FILTER (WHERE NOT own_key), 0)::bigint as "nano_usd!",
                COALESCE(SUM(nano_usd) FILTER (WHERE NOT own_key AND browser), 0)::bigint
                    as "browser_nano_usd!",
                COUNT(*) FILTER (WHERE NOT own_key AND nano_usd IS NULL) as "unpriced_calls!",
                COUNT(*) FILTER (WHERE own_key) as "own_key_calls!"
            FROM call
            GROUP BY GROUPING SETS ((call.start), (call.feature, call.model))
            "#,
            user_id,
            period.since(),
            period.until(),
            unit(period),
            &MACHINE_TIMES as &[&str],
        )
        .fetch_all(&mut *transaction)
        .await?;
        transaction.commit().await?;

        let mut amounts = Vec::with_capacity(rows.len());
        for row in rows {
            if let Group::Amount(amount) = row.try_into()? {
                amounts.push(amount);
            }
        }
        Ok(amounts)
    }

    async fn read_team(
        &self,
        team_id: Uuid,
        period: RecentPeriod,
    ) -> Result<TeamRecentRows, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        sqlx::query!("SET LOCAL statement_timeout = '15s'")
            .execute(&mut *transaction)
            .await?;
        let recorded_since = sqlx::query_scalar!(
            "SELECT MIN(valid_from) FROM owner_team_membership_history WHERE team_id = $1",
            team_id,
        )
        .fetch_one(&mut *transaction)
        .await?;
        // As in the report by period: a change of role ends one interval and
        // starts the next, so they are merged first and no call is in two. Each
        // merged interval is one range of an `ai_usage` index on
        // (user_id, created_at).
        let rows = sqlx::query_as!(
            GroupRow,
            r#"
            WITH seat AS MATERIALIZED (
                SELECT history.user_profile_id as user_id,
                       unnest(range_agg(tstzrange(history.valid_from, history.valid_until)))
                           as during
                FROM owner_team_membership_history history
                WHERE history.team_id = $1 AND history.user_profile_id IS NOT NULL
                  AND history.valid_from < $3
                  AND (history.valid_until IS NULL OR history.valid_until > $2)
                GROUP BY history.user_profile_id
            ), call AS (
                SELECT usage.user_id, usage.feature, usage.model,
                       date_trunc($4, usage.created_at, 'UTC') as start,
                       usage.input_tokens, usage.output_tokens,
                       usage.cache_read_input_tokens + usage.cache_write_input_tokens
                           as cached_tokens,
                       ROUND(usage.audio_seconds * 1000)::bigint as audio_ms,
                       usage.model = ANY($5) as browser,
                       usage.agent_api_key_id IS NOT NULL as own_key,
                       ROUND(usage.total::float8 * 1000000000)::bigint as nano_usd
                FROM seat
                JOIN ai_usage usage
                  ON usage.user_id = seat.user_id
                 AND usage.created_at >= GREATEST($2, lower(seat.during))
                 AND usage.created_at < LEAST($3, upper(seat.during))
            )
            SELECT
                call.user_id as "user_id?",
                EXISTS (
                    SELECT 1 FROM team_user member
                    WHERE member.team_id = $1 AND member.user_id = call.user_id
                ) as "current!",
                call.start as "start?",
                call.feature as "feature?",
                call.model as "model?",
                COUNT(*) FILTER (WHERE NOT browser) as "calls!",
                SUM(input_tokens)::bigint as "input_tokens!",
                SUM(output_tokens)::bigint as "output_tokens!",
                SUM(cached_tokens)::bigint as "cached_tokens!",
                COALESCE(SUM(audio_ms), 0)::bigint as "audio_ms!",
                COALESCE(SUM(nano_usd) FILTER (WHERE NOT own_key), 0)::bigint as "nano_usd!",
                COALESCE(SUM(nano_usd) FILTER (WHERE NOT own_key AND browser), 0)::bigint
                    as "browser_nano_usd!",
                COUNT(*) FILTER (WHERE NOT own_key AND nano_usd IS NULL) as "unpriced_calls!",
                COUNT(*) FILTER (WHERE own_key) as "own_key_calls!"
            FROM call
            GROUP BY GROUPING SETS (
                (call.start),
                (call.feature, call.model),
                (call.user_id)
            )
            "#,
            team_id,
            period.since(),
            period.until(),
            unit(period),
            &MACHINE_TIMES as &[&str],
        )
        .fetch_all(&mut *transaction)
        .await?;
        transaction.commit().await?;

        let mut team = TeamRecentRows {
            recorded_since,
            ..TeamRecentRows::default()
        };
        for row in rows {
            match row.try_into()? {
                Group::Amount(amount) => team.amounts.push(amount),
                Group::Member(member) => team.members.push(member),
            }
        }
        Ok(team)
    }
}

impl RecentConsumptionRepo for PgTeamUsageRepo {
    type Err = sqlx::Error;

    #[tracing::instrument(name = "team_usage.read_own_recent", err, skip_all)]
    async fn own(
        &self,
        person: &RoxUserIdStr<'static>,
        period: RecentPeriod,
    ) -> Result<Vec<RecentAmount>, ReadReportError<Self::Err>> {
        self.read_own(person.as_ref(), period)
            .await
            .map_err(read_error)
    }

    #[tracing::instrument(name = "team_usage.read_team_recent", err, skip_all, fields(%team_id))]
    async fn team(
        &self,
        team_id: Uuid,
        period: RecentPeriod,
    ) -> Result<TeamRecentRows, ReadReportError<Self::Err>> {
        self.read_team(team_id, period).await.map_err(read_error)
    }
}
