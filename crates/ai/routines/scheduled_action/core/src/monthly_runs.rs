//! How many runs an owner's routines start in a month.
//!
//! A run is one start of one routine, whatever started it: its schedule, an
//! event, a person, a confirmed plan or another routine, a personal bot's and
//! a sub-routine's included. Not counted: a trial; a firing that was skipped
//! or is tried again after its process died; and a run that was put off, until
//! it does start. A run that began counts however it ends.
//!
//! The count and the limit are checked in the transaction that records the run
//! ([`crate::run_lifecycle::RunLog::begin`]), so runs that start together can't
//! pass the limit. Months are UTC calendar months.
//!
//! The month's first [`FREE_MONTHLY_ROUTINE_RUNS`] runs are free on every plan,
//! the AI they use included: it counts toward no allowance. A plan with a limit
//! refuses runs past it; the others go on, on the allowance.

use std::sync::Arc;

pub use ai_billing_core::FREE_MONTHLY_ROUTINE_RUNS;
use anyhow::Result;
use chrono::{DateTime, Datelike, Months, NaiveDate, NaiveTime, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::ports::RoutinePlans;

#[cfg(test)]
mod test;

/// The first day of the UTC month `at` is in, which the month is stored as.
pub fn month_of(at: DateTime<Utc>) -> NaiveDate {
    let day = at.date_naive();
    day.with_day(1).unwrap_or(day)
}

/// When the count of the month `at` is in starts again.
pub fn resets_after(at: DateTime<Utc>) -> DateTime<Utc> {
    let month = month_of(at);
    let next = month.checked_add_months(Months::new(1)).unwrap_or(month);
    next.and_time(NaiveTime::MIN).and_utc()
}

/// The most runs an owner may start in a month. Object-safe, so the executor
/// need not know where plans are read.
#[async_trait::async_trait]
pub trait MonthlyRunLimits: Send + Sync + 'static {
    /// `owner`'s limit; `None` when nothing bounds their runs.
    async fn max_runs(&self, owner: &RoxUserIdStr<'static>) -> Result<Option<u32>>;
}

#[async_trait::async_trait]
impl<Plans: RoutinePlans> MonthlyRunLimits for Plans {
    async fn max_runs(&self, owner: &RoxUserIdStr<'static>) -> Result<Option<u32>> {
        Ok(self.plan(owner).await?.max_monthly_routine_runs())
    }
}

/// Reads how many runs were counted. Object-safe, for the same reason.
#[async_trait::async_trait]
pub trait RunCounts: Send + Sync + 'static {
    /// The runs counted for `owner` in the month that starts on `month`.
    async fn count(&self, owner: &RoxUserIdStr<'static>, month: NaiveDate) -> Result<u32>;
}

/// An owner's runs this month.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct MonthlyRuns {
    /// Runs started this month.
    pub used: u32,
    /// The most the owner's plan allows in a month; null when it has no limit.
    pub limit: Option<u32>,
    /// The runs of a month whose AI counts toward no allowance.
    pub free_runs: u32,
    /// When the count starts again: midnight UTC on the first of next month.
    #[schema(value_type = String, format = DateTime)]
    pub resets_at: DateTime<Utc>,
}

/// Tells owners how many of the month's runs they used.
pub struct MonthlyRunCounter {
    counts: Arc<dyn RunCounts>,
    limits: Arc<dyn MonthlyRunLimits>,
}

impl MonthlyRunCounter {
    /// Read counts from `counts` and limits from `limits`.
    pub fn new(counts: Arc<dyn RunCounts>, limits: Arc<dyn MonthlyRunLimits>) -> Self {
        Self { counts, limits }
    }

    /// `owner`'s runs in the month `now` is in.
    #[tracing::instrument(
        name = "routine.monthly_runs.read",
        skip_all,
        fields(used = tracing::field::Empty, limit = tracing::field::Empty),
        err
    )]
    pub async fn this_month(
        &self,
        owner: &RoxUserIdStr<'static>,
        now: DateTime<Utc>,
    ) -> Result<MonthlyRuns> {
        let (used, limit) = tokio::try_join!(
            self.counts.count(owner, month_of(now)),
            self.limits.max_runs(owner),
        )?;
        let span = tracing::Span::current();
        span.record("used", used);
        span.record("limit", limit);
        Ok(MonthlyRuns {
            used,
            limit,
            free_runs: FREE_MONTHLY_ROUTINE_RUNS,
            resets_at: resets_after(now),
        })
    }
}
