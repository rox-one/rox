//! When a bot looks around on its own and what it may bring: its owner's
//! choice.

use serde::{Deserialize, Serialize};
use strum::{AsRefStr, EnumIter, EnumString, IntoEnumIterator};
use utoipa::ToSchema;

#[cfg(test)]
mod test;

/// The most looks after events a day an owner can allow.
pub const MOST_EVENT_LOOKS: u8 = 10;

/// What a bot can bring its owner.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Hash,
    Serialize,
    Deserialize,
    ToSchema,
    AsRefStr,
    EnumIter,
    EnumString,
)]
#[serde(rename_all = "snake_case")]
#[strum(serialize_all = "snake_case")]
pub enum ProposalKind {
    /// A piece of work in several steps the bot could take on now.
    Scenario,
    /// Work that repeats, which could run by itself.
    Automation,
    /// Items that belong together, picked for the owner.
    Collection,
    /// What to know before something coming up, or about something long.
    Brief,
    /// Something in the owner's work that is easy to miss.
    Insight,
}

/// When a bot looks and what it may bring.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct InitiativePlan {
    /// It looks once a day, when the owner's day starts.
    pub on_schedule: bool,
    /// It looks after something reached the owner.
    pub on_events: bool,
    /// What it may bring, at least one.
    pub kinds: Vec<ProposalKind>,
    /// The hour the owner's day starts, 0 to 23 in their time zone. The daily
    /// look starts then, and nothing is written before.
    pub from_hour: u8,
    /// The hour from which it writes nothing more that day, up to 24.
    pub until_hour: u8,
    /// Whether it also writes on Saturdays and Sundays.
    pub weekends: bool,
    /// The most looks after events in a day, 1 to 10.
    pub event_looks_a_day: u8,
}

impl Default for InitiativePlan {
    fn default() -> Self {
        Self {
            on_schedule: true,
            on_events: true,
            kinds: ProposalKind::iter().collect(),
            from_hour: 9,
            until_hour: 19,
            weekends: false,
            event_looks_a_day: 3,
        }
    }
}

/// Why a plan is refused.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum PlanError {
    /// Nothing would ever start it.
    #[error("choose at least one of the schedule and events")]
    NeverLooks,
    /// It could bring nothing.
    #[error("choose at least one kind of proposal")]
    NoKinds,
    /// The hours name no part of a day.
    #[error("the day must start before it ends, from hour 0 to hour 24")]
    Hours,
    /// More or fewer looks than an owner can allow.
    #[error("allow 1 to 10 looks after events a day")]
    EventLooks,
}

/// A change to a bot's initiative. What is left out stays as it is.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InitiativeChange {
    /// Whether the bot looks for things to propose.
    pub enabled: bool,
    /// Whether it looks once a day, when the owner's day starts.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub on_schedule: Option<bool>,
    /// Whether it looks after something reached the owner.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub on_events: Option<bool>,
    /// What it may bring, at least one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kinds: Option<Vec<ProposalKind>>,
    /// The hour the owner's day starts, 0 to 23 in their time zone.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from_hour: Option<u8>,
    /// The hour from which it writes nothing more that day, up to 24.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until_hour: Option<u8>,
    /// Whether it also writes on Saturdays and Sundays.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weekends: Option<bool>,
    /// The most looks after events in a day, 1 to 10.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub event_looks_a_day: Option<u8>,
}

impl InitiativeChange {
    /// Only turns it on or off.
    pub fn turned(enabled: bool) -> Self {
        Self {
            enabled,
            ..Self::default()
        }
    }

    /// Whether it says anything about when it looks and what it may bring.
    pub fn changes_plan(&self) -> bool {
        *self != Self::turned(self.enabled)
    }

    /// `plan` with this change, unless it no longer fits together.
    pub fn applied_to(self, plan: InitiativePlan) -> Result<InitiativePlan, PlanError> {
        let mut kinds = self.kinds.unwrap_or(plan.kinds);
        kinds.sort_unstable();
        kinds.dedup();
        let changed = InitiativePlan {
            on_schedule: self.on_schedule.unwrap_or(plan.on_schedule),
            on_events: self.on_events.unwrap_or(plan.on_events),
            kinds,
            from_hour: self.from_hour.unwrap_or(plan.from_hour),
            until_hour: self.until_hour.unwrap_or(plan.until_hour),
            weekends: self.weekends.unwrap_or(plan.weekends),
            event_looks_a_day: self.event_looks_a_day.unwrap_or(plan.event_looks_a_day),
        };
        if !changed.on_schedule && !changed.on_events {
            return Err(PlanError::NeverLooks);
        }
        if changed.kinds.is_empty() {
            return Err(PlanError::NoKinds);
        }
        if changed.from_hour >= changed.until_hour || changed.until_hour > 24 {
            return Err(PlanError::Hours);
        }
        if !(1..=MOST_EVENT_LOOKS).contains(&changed.event_looks_a_day) {
            return Err(PlanError::EventLooks);
        }
        Ok(changed)
    }
}
