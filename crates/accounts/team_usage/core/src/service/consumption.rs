//! Team consumption service implementation.

#[cfg(test)]
mod test;

use chrono::{DateTime, Utc};
use entity_access_core::models::{EntityAccessReceipt, OwnerTeamRole};
use tracing::Instrument;
use uuid::Uuid;

use crate::ports::{ReadReportError, TeamConsumptionRepo, TeamConsumptionService};
use crate::report::{ReportPeriod, TeamConsumption, TeamConsumptionError};

use super::turns::Turns;

/// Concrete team consumption service backed by a [`TeamConsumptionRepo`].
///
/// One report per team is read at a time. A year of a large team takes seconds,
/// and someone trying out periods must not take up the service's connections.
#[derive(Debug)]
pub struct TeamConsumptionServiceImpl<R> {
    repo: R,
    reading: Turns<Uuid>,
}

impl<R: TeamConsumptionRepo> TeamConsumptionServiceImpl<R> {
    /// Create a team consumption service backed by the provided repository.
    pub fn new(repo: R) -> Self {
        Self {
            repo,
            reading: Turns::default(),
        }
    }
}

pub(super) fn internal(
    error: impl std::error::Error + Send + Sync + 'static,
) -> TeamConsumptionError {
    TeamConsumptionError::Internal(rootcause::Report::new(error).into_dynamic())
}

pub(super) fn unread<E: std::error::Error + Send + Sync + 'static>(
    error: ReadReportError<E>,
) -> TeamConsumptionError {
    match error {
        ReadReportError::TooSlow => TeamConsumptionError::TooSlow,
        ReadReportError::Other(error) => internal(error),
    }
}

impl<R: TeamConsumptionRepo> TeamConsumptionService for TeamConsumptionServiceImpl<R> {
    #[tracing::instrument(name = "team_usage.consumption", err, skip_all, fields(
        team_id = %team.entity().entity_id,
        from = %period.from(),
        to = %period.to(),
        members = tracing::field::Empty,
        days = tracing::field::Empty,
        resources = tracing::field::Empty,
    ))]
    async fn team_consumption(
        &self,
        team: EntityAccessReceipt<OwnerTeamRole>,
        period: ReportPeriod,
        now: DateTime<Utc>,
    ) -> Result<TeamConsumption, TeamConsumptionError> {
        let team_id = Uuid::parse_str(&team.entity().entity_id).map_err(internal)?;
        let _reading = self
            .reading
            .wait(team_id)
            .instrument(tracing::info_span!("team_usage.consumption.queue"))
            .await;
        let rows = self
            .repo
            .consumption(team_id, period)
            .await
            .map_err(unread)?;
        let report = TeamConsumption::new(period, now, rows);

        let span = tracing::Span::current();
        span.record("members", report.members.len());
        span.record("days", report.team.days.len());
        span.record("resources", report.team.resources.len());
        Ok(report)
    }
}
