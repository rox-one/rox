//! Lets a personal bot look around on its own and bring its owner proposals:
//! scenarios, automations, collections, briefs and insights.
//!
//! Its owner turns this on for each bot and says when and what it may bring
//! ([`settings`]). It looks through what its owner's services hold, with tools
//! that can only read:
//!
//! - on a schedule, once a day, from the hour its owner's day starts;
//! - after events ([`signals`]): something reached the owner, such as mail, a
//!   mention, a task or a meeting about to start. It waits until things settle,
//!   looks at all that came together, and does so a few times a day at most.
//!
//! It posts what it found in its chat, checked and laid out by [`proposals`].
//! Nothing it proposes happens until the owner asks for it there, in a turn
//! like any other.
//!
//! It is the first thing to stop as the owner's daily limit runs out: from the
//! warning on none starts, and one in progress ends at its next step.

use std::sync::Arc;

use ai_admission::bot_limit::{BotLimitReached, LimitLevel, Reserved, StopsAt};
use anyhow::Result;
use bot_id::BotId;
use chrono::{DateTime, Datelike, NaiveDate, Timelike, Utc, Weekday};
use chrono_tz::Tz;
use futures::StreamExt;
use rox_user_id::user_id::RoxUserIdStr;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::bot_limits::BotLimitKeeper;
use crate::models::Requester;

pub mod proposals;
pub mod settings;
pub mod signals;
#[cfg(test)]
mod test;

use proposals::Proposal;
use settings::{InitiativeChange, InitiativePlan, PlanError};
use signals::{Signal, SignalStore};

/// How many hours after the owner's day starts the daily look may still start,
/// for one that could not start at once.
const LATE_HOURS: u32 = 3;
/// How long one may look around.
pub const TIME_LIMIT: std::time::Duration = std::time::Duration::from_secs(10 * 60);
/// How many look around at once in one process.
const AT_ONCE: usize = 4;

/// Whether a bot brings proposals, when and which, and what it did.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Initiative {
    /// Its owner has it on.
    pub enabled: bool,
    /// When it looks and what it may bring.
    #[serde(flatten)]
    pub plan: InitiativePlan,
    /// The owner's day it last looked on by its schedule.
    #[schema(value_type = Option<String>, format = Date)]
    pub last_day: Option<NaiveDate>,
    /// When it last posted proposals.
    #[schema(value_type = Option<String>, format = DateTime)]
    pub last_proposed_at: Option<DateTime<Utc>>,
}

/// A bot whose owner lets it bring proposals.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InitiativeBot {
    /// The bot.
    pub bot_id: BotId,
    /// Whose bot it is.
    pub owner: RoxUserIdStr<'static>,
    /// Its name.
    pub name: String,
    /// What its owner told it to be.
    pub instructions: String,
    /// When it looks and what it may bring.
    pub plan: InitiativePlan,
    /// The owner's day it last looked on by its schedule.
    pub last_day: Option<NaiveDate>,
    /// When it last looked, for whatever reason.
    pub last_look_at: Option<DateTime<Utc>>,
    /// What it proposed lately, the newest first.
    pub recent_proposals: Vec<String>,
}

/// Why a bot looks around.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Look {
    /// Its owner's day started.
    Scheduled,
    /// These reached its owner.
    Events(Vec<Signal>),
}

impl Look {
    /// Its name in traces.
    pub const fn name(&self) -> &'static str {
        match self {
            Self::Scheduled => "schedule",
            Self::Events(_) => "events",
        }
    }
}

/// Why a request about a bot's initiative is refused.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum InitiativeError {
    /// A program asked to turn it on or to change what it may do.
    #[error("only the owner can let a bot bring proposals")]
    OnlyOwner,
    /// The user has no such personal bot.
    #[error("no such bot")]
    UnknownBot,
    /// The settings don't fit together.
    #[error(transparent)]
    Plan(#[from] PlanError),
}

/// Why a look around ends before it is done.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum InitiativeStopped {
    /// The owner's daily limit reached its warning.
    #[error("the owner's daily limit for bots is running out")]
    LimitRunsOut,
    /// It spent what it could.
    #[error("it reached the most one run may spend")]
    CapReached,
    /// It was turned off, or its bot was paused or deleted.
    #[error("it was turned off")]
    TurnedOff,
}

/// Keeps which bots bring proposals. Only personal bots that weren't deleted
/// are found.
#[async_trait::async_trait]
pub trait InitiativeStore: Send + Sync + 'static {
    /// `owner`'s bot's initiative. `None` when they have no such bot.
    async fn get(&self, owner: &RoxUserIdStr<'static>, bot: BotId) -> Result<Option<Initiative>>;

    /// Turn it on or off and set its plan. What waited for a look it no longer
    /// takes is forgotten. `None` when they have no such bot.
    async fn set(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
        enabled: bool,
        plan: &InitiativePlan,
    ) -> Result<Option<Initiative>>;

    /// The bots it is on for, without paused ones.
    async fn enabled(&self) -> Result<Vec<InitiativeBot>>;

    /// Take `day` for `bot`'s daily look at `now`, unless it was taken, the
    /// initiative is off or the bot is paused.
    async fn take_day(&self, bot: BotId, day: NaiveDate, now: DateTime<Utc>) -> Result<bool>;

    /// Take one of the `most` looks after events `bot` has on `day`, unless
    /// none is left, it looked after `rested`, the initiative or its events
    /// are off or the bot is paused.
    async fn take_event_look(
        &self,
        bot: BotId,
        day: NaiveDate,
        most: u8,
        rested: DateTime<Utc>,
        now: DateTime<Utc>,
    ) -> Result<bool>;

    /// Whether it is still on and the bot isn't paused.
    async fn is_on(&self, bot: BotId) -> Result<bool>;

    /// Keep what `bot` proposed at `at`.
    async fn proposed(&self, bot: BotId, proposal: &str, at: DateTime<Utc>) -> Result<()>;
}

/// Looks around for a bot with tools that can only read.
#[async_trait::async_trait]
pub trait ProposalWriter: Send + Sync + 'static {
    /// What `bot` proposes to its owner after `look`, nothing when nothing is
    /// worth their time. Asks `run` before each step whether to go on.
    async fn write(
        &self,
        bot: &InitiativeBot,
        look: &Look,
        run: &InitiativeRun,
    ) -> Result<Vec<Proposal>>;
}

/// The chats of bots with their owners.
#[async_trait::async_trait]
pub trait BotChats: Send + Sync + 'static {
    /// Post `proposals` as `bot` in its chat with its owner, in the owner's
    /// language, and return the text posted.
    async fn post(&self, bot: &InitiativeBot, proposals: &[Proposal]) -> Result<String>;
}

/// The time zones owners work in.
#[async_trait::async_trait]
pub trait OwnerZones: Send + Sync + 'static {
    /// `owner`'s IANA zone, when their calendar names one.
    async fn time_zone(&self, owner: &RoxUserIdStr<'static>) -> Option<String>;
}

/// Turns bots' initiative on and off and changes what they may bring.
#[derive(Clone)]
pub struct InitiativeSettings {
    store: Arc<dyn InitiativeStore>,
}

impl InitiativeSettings {
    /// Keep the settings in `store`.
    pub fn new(store: Arc<dyn InitiativeStore>) -> Self {
        Self { store }
    }

    /// `owner`'s bot's initiative.
    pub async fn get(&self, owner: &RoxUserIdStr<'static>, bot: BotId) -> Result<Initiative> {
        let found = self.store.get(owner, bot).await?;
        found.ok_or_else(|| InitiativeError::UnknownBot.into())
    }

    /// Change it. Only a person turns it on or changes its plan; a program may
    /// turn it off, as it may pause a bot.
    pub async fn set(
        &self,
        requester: Requester,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
        change: InitiativeChange,
    ) -> Result<Initiative> {
        if requester != Requester::Person && (change.enabled || change.changes_plan()) {
            return Err(InitiativeError::OnlyOwner.into());
        }
        let enabled = change.enabled;
        let now = self.get(owner, bot).await?.plan;
        let plan = change.applied_to(now).map_err(InitiativeError::Plan)?;
        let changed = self.store.set(owner, bot, enabled, &plan).await?;
        changed.ok_or_else(|| InitiativeError::UnknownBot.into())
    }
}

/// One look around in progress, held to what it may spend.
pub struct InitiativeRun {
    store: Arc<dyn InitiativeStore>,
    limits: Arc<BotLimitKeeper>,
    owner: RoxUserIdStr<'static>,
    bot: BotId,
    /// What the bot may have spent today when it ends.
    until_micros: i64,
}

impl InitiativeRun {
    /// Start one for `bot` when its owner's limit and its own caps leave room.
    async fn start(
        store: Arc<dyn InitiativeStore>,
        limits: Arc<BotLimitKeeper>,
        bot: &InitiativeBot,
    ) -> Result<Self> {
        let day = limits.today(&bot.owner).await?;
        if day.level() != LimitLevel::Open {
            return Err(InitiativeStopped::LimitRunsOut.into());
        }
        // A bot the limit doesn't know was deleted meanwhile.
        let today = day
            .bot(bot.bot_id.as_uuid())
            .ok_or(InitiativeStopped::TurnedOff)?;
        let cap = day
            .allot(today, StopsAt::Warning, Reserved::default())
            .map_err(|reached| match reached {
                BotLimitReached::BotCap => InitiativeStopped::CapReached,
                _ => InitiativeStopped::LimitRunsOut,
            })?;
        Ok(Self {
            store,
            limits,
            owner: bot.owner.clone(),
            bot: bot.bot_id,
            until_micros: today.spent_micros.saturating_add(cap),
        })
    }

    /// Whether it may take another step. Unlike an automation's run, one in
    /// progress doesn't go on past the limit's warning.
    pub async fn goes_on(&self) -> Result<()> {
        if !self.store.is_on(self.bot).await? {
            return Err(InitiativeStopped::TurnedOff.into());
        }
        let day = self.limits.today(&self.owner).await?;
        if day.level() != LimitLevel::Open {
            return Err(InitiativeStopped::LimitRunsOut.into());
        }
        // The bot's other work today counts too: that stops it early, never
        // late.
        let today = day
            .bot(self.bot.as_uuid())
            .ok_or(InitiativeStopped::TurnedOff)?;
        if today.spent_micros >= self.until_micros {
            return Err(InitiativeStopped::CapReached.into());
        }
        Ok(())
    }
}

/// Lets the bots it is on for look around on schedule and after events.
pub struct Initiatives {
    store: Arc<dyn InitiativeStore>,
    signals: Arc<dyn SignalStore>,
    limits: Arc<BotLimitKeeper>,
    zones: Arc<dyn OwnerZones>,
    writer: Arc<dyn ProposalWriter>,
    chats: Arc<dyn BotChats>,
}

impl Initiatives {
    /// Run them over these ports.
    pub fn new(
        store: Arc<dyn InitiativeStore>,
        signals: Arc<dyn SignalStore>,
        limits: Arc<BotLimitKeeper>,
        zones: Arc<dyn OwnerZones>,
        writer: Arc<dyn ProposalWriter>,
        chats: Arc<dyn BotChats>,
    ) -> Self {
        Self {
            store,
            signals,
            limits,
            zones,
            writer,
            chats,
        }
    }

    /// Let every bot that is due at `now` look around. One that fails doesn't
    /// hold up the others.
    #[tracing::instrument(name = "bot_initiative.run_due", skip_all, err)]
    pub async fn run_due(&self, now: DateTime<Utc>) -> Result<()> {
        // What nobody looked at in time is no reason to interrupt any more.
        self.signals.forget_before(now - signals::FRESH).await?;
        let bots = self.store.enabled().await?;
        futures::stream::iter(bots)
            .for_each_concurrent(AT_ONCE, |bot| async move {
                match self.run(&bot, now).await {
                    Ok(()) => {}
                    Err(error) if error.is::<InitiativeStopped>() => {
                        tracing::info!(bot_id = %bot.bot_id, %error, "a bot's initiative stopped");
                    }
                    Err(error) => {
                        tracing::warn!(bot_id = %bot.bot_id, ?error, "a bot's initiative failed");
                    }
                }
            })
            .await;
        Ok(())
    }

    async fn run(&self, bot: &InitiativeBot, now: DateTime<Utc>) -> Result<()> {
        let local = self.local(&bot.owner, now).await;
        if !works(&bot.plan, local) {
            return Ok(());
        }
        let day = local.date_naive();
        if is_morning(&bot.plan, local) && bot.last_day.is_none_or(|last| last < day) {
            // Checked before the day is taken: a limit raised before it is
            // too late still lets it look.
            let run = self.start(bot).await?;
            if !self.store.take_day(bot.bot_id, day, now).await? {
                return Ok(());
            }
            // The daily look covers what came meanwhile.
            self.signals.take(bot.bot_id, now).await?;
            return self.look(bot, &Look::Scheduled, &run).await;
        }

        if !bot.plan.on_events {
            return Ok(());
        }
        let waiting = self.signals.waiting(bot.bot_id).await?;
        let rested = signals::rested_since(&waiting, now);
        if !signals::settled(&waiting, now) || bot.last_look_at.is_some_and(|last| last > rested) {
            return Ok(());
        }
        let run = self.start(bot).await?;
        let most = bot.plan.event_looks_a_day;
        let taken = self
            .store
            .take_event_look(bot.bot_id, day, most, rested, now)
            .await?;
        if !taken {
            return Ok(());
        }
        let found = self.signals.take(bot.bot_id, now).await?;
        if found.is_empty() {
            return Ok(());
        }
        self.look(bot, &Look::Events(found), &run).await
    }

    async fn start(&self, bot: &InitiativeBot) -> Result<InitiativeRun> {
        InitiativeRun::start(Arc::clone(&self.store), Arc::clone(&self.limits), bot).await
    }

    #[tracing::instrument(
        name = "bot_initiative.look",
        skip_all,
        fields(bot_id = %bot.bot_id, reason = look.name(), proposals = tracing::field::Empty),
        err
    )]
    async fn look(&self, bot: &InitiativeBot, look: &Look, run: &InitiativeRun) -> Result<()> {
        let written = tokio::time::timeout(TIME_LIMIT, self.writer.write(bot, look, run)).await;
        // What it spent may stop the owner's automations. The review's span
        // records a failure.
        let _ = self.limits.review(&bot.owner).await;
        let found = proposals::allowed(written??, &bot.plan);
        tracing::Span::current().record("proposals", found.len());
        if found.is_empty() {
            return Ok(());
        }
        // It may have been turned off since the last step.
        if !self.store.is_on(bot.bot_id).await? {
            return Err(InitiativeStopped::TurnedOff.into());
        }
        let posted = self.chats.post(bot, &found).await?;
        self.store.proposed(bot.bot_id, &posted, Utc::now()).await
    }

    /// `now` where `owner` is.
    async fn local(&self, owner: &RoxUserIdStr<'static>, now: DateTime<Utc>) -> DateTime<Tz> {
        let zone = self.zones.time_zone(owner).await;
        let zone: Tz = zone.and_then(|zone| zone.parse().ok()).unwrap_or(Tz::UTC);
        now.with_timezone(&zone)
    }
}

/// Whether `plan` lets the bot write to its owner at `local`.
fn works(plan: &InitiativePlan, local: DateTime<Tz>) -> bool {
    let weekend = matches!(local.weekday(), Weekday::Sat | Weekday::Sun);
    let hours = u32::from(plan.from_hour)..u32::from(plan.until_hour);
    (plan.weekends || !weekend) && hours.contains(&local.hour())
}

/// Whether the daily look may start at `local`, inside the plan's hours.
fn is_morning(plan: &InitiativePlan, local: DateTime<Tz>) -> bool {
    plan.on_schedule && local.hour() < u32::from(plan.from_hour) + LATE_HOURS
}
