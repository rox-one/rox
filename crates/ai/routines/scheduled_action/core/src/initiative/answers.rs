//! What an owner did with what a bot brought: asked for it, put it off, or
//! said not to bring it again. And the log of the bot's looks, so that its
//! owner can see why it kept silent.

use std::sync::Arc;

use anyhow::Result;
use bot_id::BotId;
use chrono::{DateTime, Datelike, Days, Duration, NaiveDate, TimeZone, Utc, Weekday};
use chrono_tz::Tz;
use rox_user_id::user_id::RoxUserIdStr;
use rox_uuid::Uuid;
use serde::{Deserialize, Serialize};
use strum::{AsRefStr, EnumString};
use utoipa::ToSchema;

use super::pace::Pace;
use super::proposals::{Proposal, one_line};
use super::settings::{InitiativePlan, ProposalKind};
use super::{InitiativeError, InitiativeStore, OwnerZones, local_time, works};
use crate::models::Requester;

#[cfg(test)]
mod test;

/// How long what was put off for a little waits.
const A_LITTLE: Duration = Duration::hours(2);
/// The longest a bot explains its silence, in characters.
const LONGEST_SILENCE: usize = 300;

/// What became of something a bot brought.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema, AsRefStr, EnumString,
)]
#[serde(rename_all = "snake_case")]
#[strum(serialize_all = "snake_case")]
pub enum ProposalState {
    /// Its owner didn't answer yet.
    Open,
    /// Its owner asked for it.
    Accepted,
    /// It comes back later.
    Postponed,
    /// Its owner doesn't want it.
    Declined,
}

/// How much like it its owner doesn't want either.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema, AsRefStr, EnumString,
)]
#[serde(rename_all = "snake_case")]
#[strum(serialize_all = "snake_case")]
pub enum DeclineScope {
    /// Only this.
    This,
    /// Anything like this.
    Similar,
    /// Nothing of its kind: the kind leaves the bot's plan.
    Kind,
}

/// When something put off comes back.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Later {
    /// In two hours.
    TwoHours,
    /// When the owner's next day starts.
    Tomorrow,
    /// When the owner's next Monday starts.
    Monday,
}

/// An owner's answer to something a bot brought.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(tag = "answer", rename_all = "snake_case", deny_unknown_fields)]
pub enum ProposalAnswer {
    /// Do it. The bot hears of it from the owner's message in its chat.
    Accept {},
    /// Not now.
    Postpone {
        /// When to bring it again.
        until: Later,
    },
    /// Don't bring it again.
    Decline {
        /// Nor what else.
        scope: DeclineScope,
    },
    /// Take the last answer back.
    Reopen {},
}

/// Something a bot brought its owner.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BroughtProposal {
    /// Its id.
    #[schema(value_type = String, format = Uuid)]
    pub id: Uuid,
    /// The message in the bot's chat that shows it.
    #[schema(value_type = String, format = Uuid)]
    pub message_id: Uuid,
    /// What it is.
    pub kind: ProposalKind,
    /// Names it in a few words.
    pub title: String,
    /// What the bot will do if its owner asks for it.
    pub offer: Option<String>,
    /// What became of it.
    pub state: ProposalState,
    /// When it comes back, for one put off.
    #[schema(value_type = Option<String>, format = DateTime)]
    pub postponed_until: Option<DateTime<Utc>>,
    /// What else its owner doesn't want, for one declined.
    pub declined: Option<DeclineScope>,
}

/// Something an owner told a bot not to bring.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Refusal {
    /// Its id.
    #[schema(value_type = String, format = Uuid)]
    pub id: Uuid,
    /// What it was.
    pub kind: ProposalKind,
    /// How it was named.
    pub title: String,
    /// Whether anything like it is unwanted too.
    pub similar: bool,
}

impl Refusal {
    /// Whether it is `proposal` that the owner refused. Only the model can
    /// tell what is merely like it.
    fn names(&self, proposal: &Proposal) -> bool {
        self.kind == proposal.kind && self.title.to_lowercase() == proposal.title.to_lowercase()
    }
}

/// Those of `found` that the owner didn't refuse by name.
pub(super) fn wanted(found: Vec<Proposal>, refused: &[Refusal]) -> Vec<Proposal> {
    found
        .into_iter()
        .filter(|proposal| !refused.iter().any(|refusal| refusal.names(proposal)))
        .collect()
}

/// Why a bot looked around.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema, AsRefStr, EnumString,
)]
#[serde(rename_all = "snake_case")]
#[strum(serialize_all = "snake_case")]
pub enum LookReason {
    /// Its owner's day started.
    Schedule,
    /// Something reached its owner.
    Events,
}

/// How a look around ended.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema, AsRefStr, EnumString,
)]
#[serde(rename_all = "snake_case")]
#[strum(serialize_all = "snake_case")]
pub enum LookOutcome {
    /// The bot wrote to its owner.
    Wrote,
    /// Nothing was worth it.
    Silent,
    /// It was stopped: by a limit, or because it was turned off.
    Stopped,
    /// Something went wrong.
    Failed,
}

/// One look around, as its bot's owner sees it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct LookRecord {
    /// When it started.
    #[schema(value_type = String, format = DateTime)]
    pub at: DateTime<Utc>,
    /// Why.
    pub reason: LookReason,
    /// How it ended.
    pub outcome: LookOutcome,
    /// Why the bot kept silent, in its words, as plain text.
    pub note: Option<String>,
}

/// What a bot says of its silence, fit to show as plain text: one line, not
/// too long.
pub(super) fn silence(said: Option<String>) -> Option<String> {
    // Postgres holds no U+0000.
    let said = one_line(&said?.replace('\0', " "));
    let mut note: String = said.chars().take(LONGEST_SILENCE).collect();
    if note.len() < said.len() {
        note.push('…');
    }
    (!note.is_empty()).then_some(note)
}

/// An answer worked out, as it is kept.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KeptAnswer {
    /// Its owner asked for it.
    Accepted,
    /// It comes back at this time.
    Postponed(DateTime<Utc>),
    /// Its owner doesn't want it.
    Declined(DeclineScope),
    /// Its owner took their answer back.
    Reopened,
}

/// What a bot posted in its chat.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Posted {
    /// The message.
    pub message_id: Uuid,
    /// Its text.
    pub text: String,
}

/// Keeps what bots brought, the answers and the looks. Only personal bots that
/// weren't deleted are found.
#[async_trait::async_trait]
pub trait AnswerStore: Send + Sync + 'static {
    /// Keep that `bot` brought `proposals` in `posted` at `at`.
    async fn brought(
        &self,
        bot: BotId,
        posted: &Posted,
        proposals: &[Proposal],
        at: DateTime<Utc>,
    ) -> Result<()>;

    /// What `owner` got from `bot` lately, and from all their bots since
    /// `today` started.
    async fn pace(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
        today: DateTime<Utc>,
    ) -> Result<Pace>;

    /// What `owner`'s bot brought lately, the newest first. `None` when they
    /// have no such bot.
    async fn recent(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
    ) -> Result<Option<Vec<BroughtProposal>>>;

    /// One thing one of `owner`'s bots brought, and the bot.
    async fn find(
        &self,
        owner: &RoxUserIdStr<'static>,
        proposal: Uuid,
    ) -> Result<Option<(BotId, BroughtProposal)>>;

    /// Keep `answer`, unless it is answered already, or, to reopen it, isn't.
    /// Says whether it did. Declining this or what is like it keeps a
    /// [`Refusal`], and reopening forgets it.
    async fn answer(&self, proposal: Uuid, answer: KeptAnswer) -> Result<bool>;

    /// Take what `bot` is to bring again at `now`, a few at most. Nobody else
    /// gets them until `retry`, when they are due once more.
    async fn take_due(
        &self,
        bot: BotId,
        now: DateTime<Utc>,
        retry: DateTime<Utc>,
    ) -> Result<Vec<(Uuid, Proposal)>>;

    /// `proposals` are in `posted` now, and open again.
    async fn returned(&self, proposals: &[Uuid], posted: &Posted) -> Result<()>;

    /// What `bot` shouldn't bring, the latest first.
    async fn refused(&self, bot: BotId) -> Result<Vec<Refusal>>;

    /// Let `owner`'s bot bring it again. Says whether there was one.
    async fn forget_refusal(&self, owner: &RoxUserIdStr<'static>, refusal: Uuid) -> Result<bool>;

    /// Keep a look `bot` took.
    async fn looked(&self, bot: BotId, look: &LookRecord) -> Result<()>;

    /// The last looks of `bot`, the newest first.
    async fn looks(&self, bot: BotId) -> Result<Vec<LookRecord>>;
}

/// What owners do with what their bots bring.
#[derive(Clone)]
pub struct InitiativeAnswers {
    bots: Arc<dyn InitiativeStore>,
    answers: Arc<dyn AnswerStore>,
    zones: Arc<dyn OwnerZones>,
}

impl InitiativeAnswers {
    /// Keep answers in `answers`, for bots whose plans are in `bots`.
    pub fn new(
        bots: Arc<dyn InitiativeStore>,
        answers: Arc<dyn AnswerStore>,
        zones: Arc<dyn OwnerZones>,
    ) -> Self {
        Self {
            bots,
            answers,
            zones,
        }
    }

    /// What `owner`'s bot brought lately.
    pub async fn recent(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
    ) -> Result<Vec<BroughtProposal>> {
        let found = self.answers.recent(owner, bot).await?;
        found.ok_or_else(|| InitiativeError::UnknownBot.into())
    }

    /// What `owner` told their bot not to bring.
    pub async fn refused(&self, owner: &RoxUserIdStr<'static>, bot: BotId) -> Result<Vec<Refusal>> {
        self.plan(owner, bot).await?;
        self.answers.refused(bot).await
    }

    /// The last looks of `owner`'s bot.
    pub async fn looks(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
    ) -> Result<Vec<LookRecord>> {
        self.plan(owner, bot).await?;
        self.answers.looks(bot).await
    }

    /// Let a bot bring what its owner refused.
    pub async fn forget_refusal(
        &self,
        requester: Requester,
        owner: &RoxUserIdStr<'static>,
        refusal: Uuid,
    ) -> Result<()> {
        in_person(requester)?;
        if !self.answers.forget_refusal(owner, refusal).await? {
            return Err(InitiativeError::UnknownProposal.into());
        }
        Ok(())
    }

    /// Answer something a bot brought. Only a person does: a bot would
    /// otherwise agree with itself.
    #[tracing::instrument(name = "bot_initiative.answer", skip_all, fields(proposal_id = %proposal), err)]
    pub async fn answer(
        &self,
        requester: Requester,
        owner: &RoxUserIdStr<'static>,
        proposal: Uuid,
        answer: ProposalAnswer,
        now: DateTime<Utc>,
    ) -> Result<BroughtProposal> {
        in_person(requester)?;
        let (bot, brought) = self.find(owner, proposal).await?;
        let kept = match answer {
            ProposalAnswer::Accept {} => KeptAnswer::Accepted,
            ProposalAnswer::Reopen {} => KeptAnswer::Reopened,
            ProposalAnswer::Decline { scope } => KeptAnswer::Declined(scope),
            ProposalAnswer::Postpone { until } => {
                let plan = self.plan(owner, bot).await?.plan;
                let local = local_time(self.zones.as_ref(), owner, now).await;
                KeptAnswer::Postponed(returns_at(&plan, local, until))
            }
        };
        if !self.answers.answer(proposal, kept).await? {
            return Err(InitiativeError::AnsweredAlready.into());
        }
        if kept == KeptAnswer::Declined(DeclineScope::Kind) {
            self.leave_out(owner, bot, brought.kind).await?;
        }
        Ok(self.find(owner, proposal).await?.1)
    }

    /// Take `kind` out of what `bot` may bring. Without any left, it is off.
    async fn leave_out(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
        kind: ProposalKind,
    ) -> Result<()> {
        let now = self.plan(owner, bot).await?;
        let mut plan = now.plan.clone();
        plan.kinds.retain(|one| *one != kind);
        let (enabled, plan) = if plan.kinds.is_empty() {
            (false, now.plan)
        } else {
            (now.enabled, plan)
        };
        self.bots.set(owner, bot, enabled, &plan).await?;
        Ok(())
    }

    async fn plan(&self, owner: &RoxUserIdStr<'static>, bot: BotId) -> Result<super::Initiative> {
        let found = self.bots.get(owner, bot).await?;
        found.ok_or_else(|| InitiativeError::UnknownBot.into())
    }

    async fn find(
        &self,
        owner: &RoxUserIdStr<'static>,
        proposal: Uuid,
    ) -> Result<(BotId, BroughtProposal)> {
        let found = self.answers.find(owner, proposal).await?;
        found.ok_or_else(|| InitiativeError::UnknownProposal.into())
    }
}

pub(super) fn in_person(requester: Requester) -> Result<()> {
    if requester != Requester::Person {
        return Err(InitiativeError::OnlyOwner.into());
    }
    Ok(())
}

/// When something put off at `now` comes back: never outside the hours the bot
/// may write in.
fn returns_at(plan: &InitiativePlan, now: DateTime<Tz>, later: Later) -> DateTime<Utc> {
    let today = now.date_naive();
    let at = match later {
        Later::TwoHours => now + A_LITTLE,
        Later::Tomorrow => starts(plan, today + Days::new(1), now),
        Later::Monday => {
            let passed = today.weekday().days_since(Weekday::Mon);
            starts(plan, today + Days::new(u64::from(7 - passed)), now)
        }
    };
    if works(plan, at) {
        return at.to_utc();
    }
    // The first start of a day it may write in. One after two hours may be
    // before today's.
    (0..=7)
        .map(|days| starts(plan, at.date_naive() + Days::new(days), now))
        .find(|start| *start >= at && works(plan, *start))
        .unwrap_or(at)
        .to_utc()
}

/// When `day` starts for the owner. Where clocks skip that hour, the next one
/// that exists.
fn starts(plan: &InitiativePlan, day: NaiveDate, now: DateTime<Tz>) -> DateTime<Tz> {
    let zone = now.timezone();
    (u32::from(plan.from_hour)..24)
        .filter_map(|hour| day.and_hms_opt(hour, 0, 0))
        .find_map(|time| zone.from_local_datetime(&time).earliest())
        .unwrap_or(now + Duration::days(1))
}
