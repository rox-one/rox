//! What reached a bot's owner and may be worth a look: which item, never what
//! it says. The bot reads the item itself, as its owner.
//!
//! They come from the owner's notifications: what Rox already found worth
//! telling them, addressed to them, and by nobody's own hand.

use std::sync::Arc;

use anyhow::Result;
use bot_id::BotId;
use chrono::{DateTime, Duration, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use strum::{AsRefStr, EnumString};

#[cfg(test)]
mod test;

/// How long after the last signal a look starts, so that a conversation in
/// progress is looked at once it pauses.
const QUIET: Duration = Duration::minutes(10);
/// How long the oldest waits at most, however much keeps coming.
const LONGEST_WAIT: Duration = Duration::minutes(45);
/// How long after a look a bot leaves its owner alone.
const REST: Duration = Duration::hours(2);
/// The same when a meeting is about to start.
const REST_BEFORE_MEETING: Duration = Duration::minutes(30);
/// How long a signal is worth a look.
pub(super) const FRESH: Duration = Duration::hours(12);

/// The notification for each message in a conversation.
const CHANNEL_MESSAGE: &str = "channel_message_send";

/// What happened.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, AsRefStr, EnumString)]
#[strum(serialize_all = "snake_case")]
pub enum SignalKind {
    /// Mail arrived.
    Mail,
    /// Somebody wrote to the owner, mentioned or answered them.
    Message,
    /// Somebody commented on something of theirs, or mentioned them there.
    Comment,
    /// A task was given to them.
    Task,
    /// Something was shared with them.
    Shared,
    /// Something in their calendar is about to start.
    Meeting,
    /// A reminder of theirs came due.
    Reminder,
}

impl SignalKind {
    /// What a notification of `notification_type` says, if it is worth a look.
    /// A closed list: a new type of notification starts nothing by itself.
    pub fn of_notification(notification_type: &str) -> Option<Self> {
        Some(match notification_type {
            "new_email" => Self::Mail,
            CHANNEL_MESSAGE
            | "channel_mention"
            | "channel_message_reply"
            | "external_chat_message" => Self::Message,
            "document_mention"
            | "mentioned_in_document_comment"
            | "replied_to_document_comment_thread"
            | "commented_on_document"
            | "initiative_discussion"
            | "crm_discussion" => Self::Comment,
            "task_assigned" => Self::Task,
            "entity_access_granted" => Self::Shared,
            "calendar_event_reminder" => Self::Meeting,
            "reminder" => Self::Reminder,
            _ => return None,
        })
    }

    /// Whether another person has to be behind it. Mail names its sender by
    /// address, and nobody sends a meeting or a reminder.
    const fn needs_sender(self) -> bool {
        matches!(
            self,
            Self::Message | Self::Comment | Self::Task | Self::Shared
        )
    }

    /// Whether it can't wait for things to settle.
    const fn is_soon(self) -> bool {
        matches!(self, Self::Meeting)
    }
}

/// Something that reached an owner.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Signal {
    /// What happened.
    pub kind: SignalKind,
    /// The type of the item it happened to.
    pub entity_type: String,
    /// The item it happened to.
    pub entity_id: String,
    /// When it first happened to the item since the last look.
    pub first_at: DateTime<Utc>,
    /// When it last did.
    pub at: DateTime<Utc>,
}

/// A notification that reached people, without what it says.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Notified {
    /// Who got it.
    pub recipients: Vec<RoxUserIdStr<'static>>,
    /// Who caused it, when a person did.
    pub sender: Option<RoxUserIdStr<'static>>,
    /// Its type.
    pub notification_type: String,
    /// Whether it is about a message in a conversation of two.
    pub direct: bool,
    /// The type of the item it is about.
    pub entity_type: String,
    /// The item it is about.
    pub entity_id: String,
    /// When it was created.
    pub at: DateTime<Utc>,
}

impl Notified {
    /// What it tells a bot. `None` when it isn't worth a look or a bot is
    /// behind it: a bot's own message must never start another look.
    fn signal(&self) -> Option<Signal> {
        let kind = SignalKind::of_notification(&self.notification_type)?;
        if kind.needs_sender() && self.sender.is_none() {
            return None;
        }
        // Anything said in a busy channel isn't said to its members.
        if self.notification_type == CHANNEL_MESSAGE && !self.direct {
            return None;
        }
        Some(Signal {
            kind,
            entity_type: self.entity_type.clone(),
            entity_id: self.entity_id.clone(),
            first_at: self.at,
            at: self.at,
        })
    }

    /// Who hears of it: nobody of their own doing.
    fn others(&self) -> Vec<RoxUserIdStr<'static>> {
        self.recipients
            .iter()
            .filter(|person| self.sender.as_ref() != Some(*person))
            .cloned()
            .collect()
    }
}

/// Keeps what waits for a bot's look.
#[async_trait::async_trait]
pub trait SignalStore: Send + Sync + 'static {
    /// Keep `signal` for each bot of `owners` that looks after events, isn't
    /// paused and hasn't looked since. The same thing happening to the same
    /// item is kept once, with its first and last time. Returns how many bots
    /// it waits for.
    async fn add(&self, owners: &[RoxUserIdStr<'static>], signal: &Signal) -> Result<u64>;

    /// What waits for `bot`.
    async fn waiting(&self, bot: BotId) -> Result<Vec<Signal>>;

    /// Take what waited for `bot` at `until`, the latest first.
    async fn take(&self, bot: BotId, until: DateTime<Utc>) -> Result<Vec<Signal>>;

    /// Forget what last happened before `then`.
    async fn forget_before(&self, then: DateTime<Utc>) -> Result<()>;
}

/// When a bot must have looked last to look at `waiting`: its owner gets a
/// rest, a shorter one when a meeting is about to start.
pub(super) fn rested_since(waiting: &[Signal], now: DateTime<Utc>) -> DateTime<Utc> {
    let soon = waiting.iter().any(|signal| signal.kind.is_soon());
    now - if soon { REST_BEFORE_MEETING } else { REST }
}

/// Whether a bot may look at what waits: things settled, waited long enough,
/// or a meeting is about to start.
pub(super) fn settled(waiting: &[Signal], now: DateTime<Utc>) -> bool {
    let Some(last) = waiting.iter().map(|signal| signal.at).max() else {
        return false;
    };
    last <= now - QUIET
        || waiting
            .iter()
            .any(|signal| signal.kind.is_soon() || signal.first_at <= now - LONGEST_WAIT)
}

/// Keeps what owners' notifications say for their bots' next look.
#[derive(Clone)]
pub struct InitiativeSignals {
    store: Arc<dyn SignalStore>,
}

impl InitiativeSignals {
    /// Keep them in `store`.
    pub fn new(store: Arc<dyn SignalStore>) -> Self {
        Self { store }
    }

    /// Note `notified`, if a bot of a recipient's should look at it. Noting it
    /// again changes nothing.
    #[tracing::instrument(
        name = "bot_initiative.note",
        skip_all,
        fields(entity_id = %notified.entity_id, kind = tracing::field::Empty, bots = tracing::field::Empty),
        err
    )]
    pub async fn note(&self, notified: &Notified) -> Result<()> {
        let Some(signal) = notified.signal() else {
            return Ok(());
        };
        let owners = notified.others();
        if owners.is_empty() {
            return Ok(());
        }
        let bots = self.store.add(&owners, &signal).await?;
        let span = tracing::Span::current();
        span.record("kind", signal.kind.as_ref());
        span.record("bots", bots);
        Ok(())
    }
}
