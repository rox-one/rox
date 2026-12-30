//! What a person, or a whole team, consumed in the last day, week or month.
//!
//! The windows end now, as those of the public statistics do, so the same
//! person's 30 days are the same calls in both places.

#[cfg(test)]
mod test;

use std::collections::{BTreeMap, HashMap};

use chrono::{DateTime, TimeDelta, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use serde::{Deserialize, Serialize};

use crate::report::{
    ConsumedResource, Consumption, MemberSeat, ResourceConsumption, most_used_first,
};

/// How far back to look.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    Hash,
    PartialOrd,
    Ord,
    Serialize,
    Deserialize,
    utoipa::ToSchema,
)]
pub enum RecentWindow {
    /// The last 24 hours, by hour.
    #[serde(rename = "24h")]
    Day,
    /// The last 7 days, by day.
    #[serde(rename = "7d")]
    Week,
    /// The last 30 days, by day.
    #[serde(rename = "30d")]
    Month,
}

/// How wide the parts of a window are, in UTC.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub enum RecentStep {
    /// Whole hours.
    Hour,
    /// Whole days.
    Day,
}

impl RecentWindow {
    /// The window's length.
    pub fn length(self) -> TimeDelta {
        match self {
            Self::Day => TimeDelta::hours(24),
            Self::Week => TimeDelta::days(7),
            Self::Month => TimeDelta::days(30),
        }
    }

    /// What the window is broken down by.
    pub fn step(self) -> RecentStep {
        match self {
            Self::Day => RecentStep::Hour,
            Self::Week | Self::Month => RecentStep::Day,
        }
    }
}

/// A window as seen at one moment.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RecentPeriod {
    window: RecentWindow,
    until: DateTime<Utc>,
}

impl RecentPeriod {
    /// The window that ends at `now`.
    pub fn new(window: RecentWindow, now: DateTime<Utc>) -> Self {
        Self { window, until: now }
    }

    /// Which window it is.
    pub fn window(&self) -> RecentWindow {
        self.window
    }

    /// The first instant in it.
    pub fn since(&self) -> DateTime<Utc> {
        self.until - self.window.length()
    }

    /// The first instant after it.
    pub fn until(&self) -> DateTime<Utc> {
        self.until
    }
}

/// The consumption of one step of a window.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct StepConsumption {
    /// When the UTC hour or day starts. The first one may start before the
    /// window and then holds only what is in the window.
    pub start: DateTime<Utc>,
    /// What was used in it.
    pub used: Consumption,
}

/// The same consumption three ways: `steps` and `resources` each add up to
/// `total`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RecentBreakdown {
    /// The whole window.
    pub total: Consumption,
    /// By hour or day, oldest first, without those nothing was used in.
    pub steps: Vec<StepConsumption>,
    /// By resource, the most expensive first.
    pub resources: Vec<ResourceConsumption>,
}

/// What one person consumed lately, on every team and on none.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct OwnRecentConsumption {
    /// How far back it goes.
    pub window: RecentWindow,
    /// What `used.steps` are.
    pub step: RecentStep,
    /// The first instant counted.
    pub since: DateTime<Utc>,
    /// When this was read. Later usage isn't in it.
    pub read_at: DateTime<Utc>,
    /// What they used.
    pub used: RecentBreakdown,
}

/// Someone's part of a team's recent consumption.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct MemberRecentConsumption {
    /// Who.
    #[schema(value_type = String)]
    pub user_id: RoxUserIdStr<'static>,
    /// Whether they still are on the team.
    pub seat: MemberSeat,
    /// What they used while they were on the team.
    pub used: Consumption,
}

/// A team's recent consumption, for its owner.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TeamRecentConsumption {
    /// How far back it goes.
    pub window: RecentWindow,
    /// What `used.steps` are.
    pub step: RecentStep,
    /// The first instant counted.
    pub since: DateTime<Utc>,
    /// When this was read. Later usage isn't in it.
    pub read_at: DateTime<Utc>,
    /// Since when it is recorded who is on the team. Earlier usage can't be
    /// told apart from people's own and isn't counted.
    pub recorded_since: Option<DateTime<Utc>>,
    /// The whole team.
    pub used: RecentBreakdown,
    /// Everyone who used something, the most tokens first. They add up to the
    /// team.
    pub members: Vec<MemberRecentConsumption>,
}

/// What a recorded amount is broken down by.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RecentSlice {
    /// The UTC hour or day that starts then.
    Step(DateTime<Utc>),
    /// One resource.
    Resource(ConsumedResource),
}

/// The amount in one slice. Every call is in exactly one step and in exactly
/// one resource.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecentAmount {
    /// In which slice.
    pub slice: RecentSlice,
    /// How much.
    pub used: Consumption,
}

/// What a repository read for a team.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct TeamRecentRows {
    /// Since when it is recorded who is on the team.
    pub recorded_since: Option<DateTime<Utc>>,
    /// The team's amounts.
    pub amounts: Vec<RecentAmount>,
    /// Each person's whole amount.
    pub members: Vec<MemberRecentConsumption>,
}

impl RecentBreakdown {
    /// Adds `amounts` up.
    pub fn new(amounts: Vec<RecentAmount>) -> Self {
        let mut steps: BTreeMap<DateTime<Utc>, Consumption> = BTreeMap::new();
        let mut resources: HashMap<ConsumedResource, Consumption> = HashMap::new();
        for RecentAmount { slice, used } in amounts {
            match slice {
                RecentSlice::Step(start) => *steps.entry(start).or_default() += used,
                RecentSlice::Resource(resource) => {
                    *resources.entry(resource).or_default() += used;
                }
            }
        }
        let mut total = Consumption::default();
        for used in steps.values() {
            total += *used;
        }
        let mut resources: Vec<_> = resources
            .into_iter()
            .map(|(resource, used)| ResourceConsumption { resource, used })
            .collect();
        resources.sort_by(|a, b| {
            most_used_first(&a.used)
                .cmp(&most_used_first(&b.used))
                .then_with(|| a.resource.cmp(&b.resource))
        });
        Self {
            total,
            steps: steps
                .into_iter()
                .map(|(start, used)| StepConsumption { start, used })
                .collect(),
            resources,
        }
    }
}

impl OwnRecentConsumption {
    /// Adds one person's `amounts` up.
    pub fn new(period: RecentPeriod, amounts: Vec<RecentAmount>) -> Self {
        Self {
            window: period.window(),
            step: period.window().step(),
            since: period.since(),
            read_at: period.until(),
            used: RecentBreakdown::new(amounts),
        }
    }
}

impl TeamRecentConsumption {
    /// Adds a team's `rows` up.
    pub fn new(period: RecentPeriod, rows: TeamRecentRows) -> Self {
        let mut members = rows.members;
        members.sort_by(|a, b| {
            let tokens =
                |it: &MemberRecentConsumption| it.used.input_tokens + it.used.output_tokens;
            tokens(b)
                .cmp(&tokens(a))
                .then_with(|| a.user_id.as_ref().cmp(b.user_id.as_ref()))
        });
        Self {
            window: period.window(),
            step: period.window().step(),
            since: period.since(),
            read_at: period.until(),
            recorded_since: rows.recorded_since,
            used: RecentBreakdown::new(rows.amounts),
            members,
        }
    }
}
