//! Ports (trait contracts) for reading.

use chrono::{DateTime, Utc};
use rox_user_id::user_id::RoxUserIdStr;

use crate::models::{Facts, Prediction, Source};

use super::models::{Claim, Finished, Reading, Trace};

/// What a profile already holds when a read starts.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Known {
    /// Its facts.
    pub facts: Facts,
    /// Its recent predictions.
    pub predictions: Vec<Prediction>,
}

/// Outbound persistence port for reads.
pub trait ProfileReadings: Send + Sync + 'static {
    /// The error type returned by storage operations.
    type Err: std::error::Error + Send + Sync + 'static;

    /// Take the profile that has waited the longest at `now`, for nobody else
    /// until `lease_until`.
    fn claim(
        &self,
        now: DateTime<Utc>,
        lease_until: DateTime<Utc>,
    ) -> impl Future<Output = Result<Option<Claim>, Self::Err>> + Send;

    /// What the profile holds, with the predictions made since `since`.
    fn known(
        &self,
        user_id: &RoxUserIdStr<'_>,
        since: DateTime<Utc>,
    ) -> impl Future<Output = Result<Known, Self::Err>> + Send;

    /// Store the reading and release the claim, all at once. What rests on a
    /// source the person has switched off meanwhile is left out. False when
    /// the claim no longer holds, and then nothing is stored.
    fn store(
        &self,
        claim: &Claim,
        finished: &Finished,
        reading: Reading,
    ) -> impl Future<Output = Result<bool, Self::Err>> + Send;

    /// Release the claim of a failed read, to be tried again at `next`.
    fn postpone(
        &self,
        claim: &Claim,
        next: DateTime<Utc>,
    ) -> impl Future<Output = Result<(), Self::Err>> + Send;
}

/// What the person did in the app and its connected services. Only their own
/// actions and words: nothing another person wrote.
pub trait Traces: Send + Sync + 'static {
    /// The error type returned by a source.
    type Err: std::error::Error + Send + Sync + 'static;

    /// The newest traces of one source in `since..until`, for the person
    /// whose read `claim` is.
    fn traces(
        &self,
        claim: &Claim,
        source: Source,
        since: DateTime<Utc>,
        until: DateTime<Utc>,
    ) -> impl Future<Output = Result<Vec<Trace>, Self::Err>> + Send;
}

/// The model that reads. Its usage is the person's.
pub trait ProfileReader: Send + Sync + 'static {
    /// The error type returned by the model call.
    type Err: std::error::Error + Send + Sync + 'static;

    /// One answer to `input` under `system`, as JSON that matches `schema`.
    fn read(
        &self,
        user_id: &RoxUserIdStr<'static>,
        system: String,
        input: String,
        schema: serde_json::Value,
    ) -> impl Future<Output = Result<serde_json::Value, Self::Err>> + Send;
}
