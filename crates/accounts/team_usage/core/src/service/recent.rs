//! Recent consumption service implementation.

#[cfg(test)]
mod test;

use entity_access_core::models::{EntityAccessReceipt, OwnerTeamRole};
use rox_user_id::user_id::RoxUserIdStr;
use tracing::Instrument;
use uuid::Uuid;

use crate::ports::{RecentConsumptionRepo, RecentConsumptionService};
use crate::recent::{OwnRecentConsumption, RecentPeriod, TeamRecentConsumption};
use crate::report::TeamConsumptionError;

use super::consumption::{internal, unread};
use super::turns::Turns;

/// Concrete recent consumption service backed by a [`RecentConsumptionRepo`].
///
/// One read per person and one per team at a time.
#[derive(Debug)]
pub struct RecentConsumptionServiceImpl<R> {
    repo: R,
    people: Turns<RoxUserIdStr<'static>>,
    teams: Turns<Uuid>,
}

impl<R: RecentConsumptionRepo> RecentConsumptionServiceImpl<R> {
    /// Create a recent consumption service backed by the provided repository.
    pub fn new(repo: R) -> Self {
        Self {
            repo,
            people: Turns::default(),
            teams: Turns::default(),
        }
    }
}

impl<R: RecentConsumptionRepo> RecentConsumptionService for RecentConsumptionServiceImpl<R> {
    #[tracing::instrument(name = "team_usage.own_recent", err, skip_all, fields(
        window = ?period.window(),
        steps = tracing::field::Empty,
        resources = tracing::field::Empty,
    ))]
    async fn own_consumption(
        &self,
        person: RoxUserIdStr<'static>,
        period: RecentPeriod,
    ) -> Result<OwnRecentConsumption, TeamConsumptionError> {
        let _reading = self
            .people
            .wait(person.clone())
            .instrument(tracing::info_span!("team_usage.own_recent.queue"))
            .await;
        let amounts = self.repo.own(&person, period).await.map_err(unread)?;
        let report = OwnRecentConsumption::new(period, amounts);

        let span = tracing::Span::current();
        span.record("steps", report.used.steps.len());
        span.record("resources", report.used.resources.len());
        Ok(report)
    }

    #[tracing::instrument(name = "team_usage.team_recent", err, skip_all, fields(
        team_id = %team.entity().entity_id,
        window = ?period.window(),
        members = tracing::field::Empty,
        steps = tracing::field::Empty,
        resources = tracing::field::Empty,
    ))]
    async fn team_consumption(
        &self,
        team: EntityAccessReceipt<OwnerTeamRole>,
        period: RecentPeriod,
    ) -> Result<TeamRecentConsumption, TeamConsumptionError> {
        let team_id = Uuid::parse_str(&team.entity().entity_id).map_err(internal)?;
        let _reading = self
            .teams
            .wait(team_id)
            .instrument(tracing::info_span!("team_usage.team_recent.queue"))
            .await;
        let rows = self.repo.team(team_id, period).await.map_err(unread)?;
        let report = TeamRecentConsumption::new(period, rows);

        let span = tracing::Span::current();
        span.record("members", report.members.len());
        span.record("steps", report.used.steps.len());
        span.record("resources", report.used.resources.len());
        Ok(report)
    }
}
