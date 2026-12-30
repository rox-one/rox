use chrono::{TimeDelta, TimeZone};
use rox_db_migrator::ROX_DB_MIGRATIONS;
use sqlx::{Pool, Postgres};
use team_usage_core::recent::{OwnRecentConsumption, RecentWindow, TeamRecentConsumption};

use super::*;

const TEAM: Uuid = Uuid::from_u128(7);

fn at(day: u32, hour: u32) -> DateTime<Utc> {
    Utc.with_ymd_and_hms(2026, 12, day, hour, 0, 0).unwrap()
}

async fn own(
    pool: &Pool<Postgres>,
    id: &str,
    period: RecentPeriod,
) -> anyhow::Result<OwnRecentConsumption> {
    let amounts = PgTeamUsageRepo::new(pool.clone())
        .own(&person(id)?, period)
        .await?;
    Ok(OwnRecentConsumption::new(period, amounts))
}

fn sum<'a>(parts: impl Iterator<Item = &'a Consumption>) -> Consumption {
    parts.fold(Consumption::default(), |mut total, part| {
        total += *part;
        total
    })
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "../../../fixtures", scripts("team_consumption"))
)]
async fn a_day_is_the_24_hours_before_now_by_the_hour(pool: Pool<Postgres>) -> anyhow::Result<()> {
    // The call at 14:00 is outside: a window ends just before now.
    let period = RecentPeriod::new(RecentWindow::Day, at(5, 14));
    let report = own(&pool, "macro|owner@example.com", period).await?;

    let steps: Vec<_> = report
        .used
        .steps
        .iter()
        .map(|it| (it.start, it.used.input_tokens, it.used.output_tokens))
        .collect();
    assert_eq!(steps, [(at(5, 12), 30, 3), (at(5, 13), 40, 4)]);
    assert_eq!(report.used.total.unpriced_calls, 1);
    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "../../../fixtures", scripts("team_consumption"))
)]
async fn a_persons_own_usage_does_not_depend_on_a_team(pool: Pool<Postgres>) -> anyhow::Result<()> {
    let period = RecentPeriod::new(RecentWindow::Month, at(28, 9));
    // One call on another team and one on this one.
    let late = own(&pool, "macro|late@example.com", period).await?;
    assert_eq!(late.used.total.calls, 2);
    assert_eq!(late.used.total.input_tokens, 5007);

    let owner = own(&pool, "macro|owner@example.com", period).await?.used;
    let days: Vec<_> = owner.steps.iter().map(|it| it.start).collect();
    assert_eq!(days, [at(1, 0) - TimeDelta::days(1), at(1, 0), at(5, 0)]);
    assert_eq!(sum(owner.resources.iter().map(|it| &it.used)), owner.total);

    let nobody = own(&pool, "macro|nobody@example.com", period).await?;
    assert_eq!(nobody.used, Default::default());
    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "../../../fixtures", scripts("team_consumption"))
)]
async fn a_team_counts_people_only_while_they_were_on_it(
    pool: Pool<Postgres>,
) -> anyhow::Result<()> {
    let period = RecentPeriod::new(RecentWindow::Month, at(28, 9));
    let rows = PgTeamUsageRepo::new(pool).team(TEAM, period).await?;
    let report = TeamRecentConsumption::new(period, rows);

    let members: Vec<_> = report
        .members
        .iter()
        .map(|it| (it.user_id.as_ref(), it.seat, it.used.calls))
        .collect();
    assert_eq!(
        members,
        [
            ("macro|owner@example.com", MemberSeat::Current, 6),
            ("macro|gone@example.com", MemberSeat::Former, 1),
            ("macro|late@example.com", MemberSeat::Current, 1),
        ]
    );
    let total = report.used.total;
    assert_eq!(total.calls, 8);
    assert_eq!(sum(report.members.iter().map(|it| &it.used)), total);
    assert_eq!(sum(report.used.resources.iter().map(|it| &it.used)), total);
    assert_eq!(
        report.recorded_since,
        Some(Utc.with_ymd_and_hms(2026, 11, 1, 0, 0, 0).unwrap())
    );
    Ok(())
}

/// stats.rox.one gets each person's last 30 days from the same rows: this is
/// the filter of its sync and what it adds up as tokens.
#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "../../../fixtures", scripts("team_consumption"))
)]
async fn a_persons_month_is_what_the_public_statistics_add_up(
    pool: Pool<Postgres>,
) -> anyhow::Result<()> {
    let now = at(28, 9);
    let public = sqlx::query!(
        r#"
        SELECT SUM(
                   a.input_tokens + a.output_tokens + COALESCE(a.cache_write_5m_tokens, 0)
                   + COALESCE(a.cache_write_1h_tokens, 0) + COALESCE(a.reasoning_tokens, 0)
               )::bigint as "tokens!"
        FROM "User" u
        JOIN ai_usage a ON u.id = a.user_id AND a.created_at >= $1::timestamptz - INTERVAL '30 days'
        WHERE u.id = 'macro|owner@example.com' AND a.created_at < $1
        "#,
        now,
    )
    .fetch_one(&pool)
    .await?;

    let period = RecentPeriod::new(RecentWindow::Month, now);
    let report = own(&pool, "macro|owner@example.com", period).await?;
    let total = report.used.total;

    assert_eq!(
        count(public.tokens)?,
        total.input_tokens + total.output_tokens
    );
    Ok(())
}
