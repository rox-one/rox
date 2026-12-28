use ai_billing_core::PlanTier;
use chrono::TimeZone;

use super::*;

const USED: u32 = 7;

struct OnPlan(PlanTier);

impl RoutinePlans for OnPlan {
    async fn plan(&self, _: &RoxUserIdStr<'static>) -> Result<PlanTier> {
        Ok(self.0)
    }
}

/// `USED` runs in December 2026, none in another month.
struct December;

#[async_trait::async_trait]
impl RunCounts for December {
    async fn count(&self, _: &RoxUserIdStr<'static>, month: NaiveDate) -> Result<u32> {
        let december = NaiveDate::from_ymd_opt(2026, 12, 1).unwrap();
        Ok(if month == december { USED } else { 0 })
    }
}

#[tokio::test]
async fn free_has_ten_thousand_runs_a_month_and_a_paid_plan_no_limit() {
    let owner = RoxUserIdStr::try_from("macro|owner@example.com".to_owned()).unwrap();
    let last_second = Utc.with_ymd_and_hms(2026, 12, 31, 23, 59, 59).unwrap();
    let new_year = Utc.with_ymd_and_hms(2027, 1, 1, 0, 0, 0).unwrap();

    for (tier, limit) in [
        (PlanTier::Free, Some(10_000)),
        (PlanTier::Premium, None),
        (PlanTier::Business, None),
        (PlanTier::Max, None),
    ] {
        let counter = MonthlyRunCounter::new(Arc::new(December), Arc::new(OnPlan(tier)));
        let december = counter.this_month(&owner, last_second).await.unwrap();
        assert_eq!(
            december,
            MonthlyRuns {
                used: USED,
                limit,
                free_runs: 10_000,
                resets_at: new_year,
            }
        );
        let january = counter.this_month(&owner, new_year).await.unwrap();
        assert_eq!(january.used, 0);
        assert_eq!(
            january.resets_at,
            Utc.with_ymd_and_hms(2027, 2, 1, 0, 0, 0).unwrap()
        );
    }
}
