use std::sync::Mutex;

use chrono::{TimeZone, Utc};
use entity_access_core::models::{
    Entity, EntityAccessAuth, EntityPermission, EntityType, TeamRole,
};
use rox_user_id::cowlike::CowLike;

use super::*;
use crate::ports::ReadReportError;
use crate::recent::{RecentAmount, RecentWindow, TeamRecentRows};

const TEAM: Uuid = Uuid::from_u128(7);

#[derive(Default)]
struct FakeRepo {
    asked: Mutex<Vec<(String, RecentPeriod)>>,
    too_slow: bool,
}

impl FakeRepo {
    fn answer<T: Default>(
        &self,
        whose: String,
        period: RecentPeriod,
    ) -> Result<T, ReadReportError<std::io::Error>> {
        self.asked.lock().unwrap().push((whose, period));
        if self.too_slow {
            return Err(ReadReportError::TooSlow);
        }
        Ok(T::default())
    }
}

impl RecentConsumptionRepo for FakeRepo {
    type Err = std::io::Error;

    async fn own(
        &self,
        person: &RoxUserIdStr<'static>,
        period: RecentPeriod,
    ) -> Result<Vec<RecentAmount>, ReadReportError<Self::Err>> {
        self.answer(person.as_ref().to_owned(), period)
    }

    async fn team(
        &self,
        team_id: Uuid,
        period: RecentPeriod,
    ) -> Result<TeamRecentRows, ReadReportError<Self::Err>> {
        self.answer(team_id.to_string(), period)
    }
}

fn person() -> RoxUserIdStr<'static> {
    RoxUserIdStr::parse_from_str("macro|first@example.com")
        .expect("valid user id")
        .into_owned()
}

fn receipt(role: TeamRole) -> Option<EntityAccessReceipt<OwnerTeamRole>> {
    EntityAccessReceipt::try_new(
        EntityAccessAuth::Authenticated(person()),
        Entity {
            entity_id: TEAM.to_string(),
            entity_type: EntityType::Team,
        },
        EntityPermission::TeamRole { role },
    )
    .ok()
}

fn last_week() -> RecentPeriod {
    let now = Utc.with_ymd_and_hms(2026, 12, 28, 9, 0, 0).unwrap();
    RecentPeriod::new(RecentWindow::Week, now)
}

#[tokio::test]
async fn a_person_reads_themselves_and_only_the_owner_reads_the_team() {
    assert!(receipt(TeamRole::Member).is_none());
    assert!(receipt(TeamRole::Admin).is_none());

    let service = RecentConsumptionServiceImpl::new(FakeRepo::default());
    let period = last_week();
    let own = service
        .own_consumption(person(), period)
        .await
        .expect("their own");
    let team = service
        .team_consumption(receipt(TeamRole::Owner).expect("the owner"), period)
        .await
        .expect("the team's");

    assert_eq!((own.since, own.read_at), (period.since(), period.until()));
    assert_eq!((team.since, team.read_at), (period.since(), period.until()));
    assert_eq!(
        *service.repo.asked.lock().unwrap(),
        [
            ("macro|first@example.com".to_owned(), period),
            (TEAM.to_string(), period),
        ]
    );
}

#[tokio::test]
async fn a_slow_read_is_told_apart_from_a_failure() {
    let service = RecentConsumptionServiceImpl::new(FakeRepo {
        too_slow: true,
        ..FakeRepo::default()
    });

    let own = service.own_consumption(person(), last_week()).await;
    let team = service
        .team_consumption(receipt(TeamRole::Owner).expect("the owner"), last_week())
        .await;

    assert!(matches!(own, Err(TeamConsumptionError::TooSlow)));
    assert!(matches!(team, Err(TeamConsumptionError::TooSlow)));
}
