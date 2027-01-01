//! How often bots write to an owner on their own: a little each day, and less
//! while nobody answers.

use chrono::{DateTime, Duration, NaiveTime, TimeZone, Utc};
use chrono_tz::Tz;

use super::Look;

/// The most messages with something new an owner gets in a day, from all their
/// bots together. What they put off themselves comes on top.
pub const MESSAGES_A_DAY: i64 = 2;
/// After this many messages of a bot in a row without an answer, events no
/// longer make it look: only the morning does.
pub const UNANSWERED_IN_A_ROW: i64 = 3;

/// What an owner got on a bot's own initiative lately.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Pace {
    /// Messages from all their bots since their day started.
    pub today: i64,
    /// Those of the bot's last [`UNANSWERED_IN_A_ROW`] messages that they
    /// neither answered with a button nor wrote after.
    pub unanswered: i64,
}

impl Pace {
    /// Whether another message today is welcome.
    pub(super) const fn has_room(self) -> bool {
        self.today < MESSAGES_A_DAY
    }

    /// Whether the bot may take `look` now.
    pub(super) const fn allows(self, look: &Look) -> bool {
        let heard = match look {
            Look::Scheduled => true,
            Look::Events(_) => self.unanswered < UNANSWERED_IN_A_ROW,
        };
        heard && self.has_room()
    }
}

/// When the owner's day started. Where clocks skip midnight, a little later.
pub(super) fn day_start(local: DateTime<Tz>) -> DateTime<Utc> {
    let midnight = local.date_naive().and_time(NaiveTime::MIN);
    (0..4)
        .map(|hours| midnight + Duration::hours(hours))
        .find_map(|time| local.timezone().from_local_datetime(&time).earliest())
        .unwrap_or(local)
        .to_utc()
}
