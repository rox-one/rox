#![deny(missing_docs)]
//! A time at the precision Postgres stores.
//!
//! The clock counts nanoseconds and `timestamptz` keeps microseconds, so a
//! `DateTime<Utc>` read back from the database can differ from the one written.
//! Comparing the two, or hashing each, then fails. [`StoredTime`] has already
//! lost what the database would drop.

use chrono::{DateTime, SubsecRound, Utc};
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[cfg(test)]
mod test;

/// Fractional digits of a second that `timestamptz` keeps.
const STORED_DIGITS: u16 = 6;

/// A UTC instant in whole microseconds, with no leap second.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(try_from = "DateTime<Utc>", into = "DateTime<Utc>")]
pub struct StoredTime(DateTime<Utc>);

/// A time finer than a microsecond, or inside a leap second.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
#[error("the time must be in whole microseconds, without a leap second")]
pub struct NotStoredPrecision;

impl StoredTime {
    /// The last whole microsecond at or before `at`: for a clock reading, or a
    /// database row, which it leaves as it is. A leap second becomes the
    /// second after it, as Postgres has none.
    #[must_use]
    pub fn floor(at: DateTime<Utc>) -> Self {
        // The conversion fails only for a leap second at the very end of
        // chrono's range.
        Self(
            DateTime::from_timestamp_micros(at.timestamp_micros())
                .unwrap_or_else(|| at.trunc_subsecs(STORED_DIGITS)),
        )
    }

    /// The instant, to compare with a clock or to bind to a query.
    #[must_use]
    pub const fn get(self) -> DateTime<Utc> {
        self.0
    }
}

/// Keeps an exact time and refuses any other, so input is never changed
/// without its sender knowing.
impl TryFrom<DateTime<Utc>> for StoredTime {
    type Error = NotStoredPrecision;

    fn try_from(at: DateTime<Utc>) -> Result<Self, Self::Error> {
        let stored = Self::floor(at);
        if stored.0 == at {
            Ok(stored)
        } else {
            Err(NotStoredPrecision)
        }
    }
}

impl From<StoredTime> for DateTime<Utc> {
    fn from(stored: StoredTime) -> Self {
        stored.0
    }
}
