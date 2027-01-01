//! Ports (trait contracts) for the living profile domain.

use chrono::{DateTime, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use uuid::Uuid;

use crate::models::{
    Briefing, Explanation, FactDetail, Facts, PersonProfileError, Prediction, ProfileState,
    Settings, Start, Topic,
};

/// Something the person said about themselves.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Told {
    /// The id of the new fact.
    pub id: Uuid,
    /// The topic it answers.
    pub topic: Topic,
    /// What they said.
    pub text: String,
    /// Names the answer, so that a repeated request makes one fact.
    pub key: String,
}

/// What became of something the person said.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TellOutcome {
    /// It is stored, now or by an earlier call with the same key.
    Stored,
    /// The profile is off.
    Off,
    /// The profile keeps no more facts.
    Full,
}

/// Outbound persistence port for living profiles. Every operation is scoped to
/// one person; those that change something return false when the person has no
/// such entry.
pub trait PersonProfileRepo: Send + Sync + 'static {
    /// The error type returned by repository operations.
    type Err: std::error::Error + Send + Sync + 'static;

    /// What the person allows, when the profile is on.
    fn settings(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> impl Future<Output = Result<Option<Settings>, Self::Err>> + Send;

    /// Switch the profile on, or change what it may learn from. What was
    /// learned only from a source that is no longer allowed is deleted.
    fn start(
        &self,
        user_id: &RoxUserIdStr<'_>,
        start: &Start,
    ) -> impl Future<Output = Result<(), Self::Err>> + Send;

    /// Delete the profile and everything in it.
    fn stop(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> impl Future<Output = Result<(), Self::Err>> + Send;

    /// Every fact, forgotten fact and closed topic.
    fn facts(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> impl Future<Output = Result<Facts, Self::Err>> + Send;

    /// The newest predictions made since `since`, newest first.
    fn predictions(
        &self,
        user_id: &RoxUserIdStr<'_>,
        since: DateTime<Utc>,
    ) -> impl Future<Output = Result<Vec<Prediction>, Self::Err>> + Send;

    /// One fact with its evidence, history and predictions.
    fn fact(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
    ) -> impl Future<Output = Result<Option<FactDetail>, Self::Err>> + Send;

    /// Store that the person agreed with a fact, or rewrote it as `text`.
    fn confirm(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
        text: Option<&str>,
    ) -> impl Future<Output = Result<bool, Self::Err>> + Send;

    /// Store what the person said.
    fn tell(
        &self,
        user_id: &RoxUserIdStr<'_>,
        told: &Told,
    ) -> impl Future<Output = Result<TellOutcome, Self::Err>> + Send;

    /// Drop everything about a fact but the text that keeps it from being
    /// learned again.
    fn forget(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
    ) -> impl Future<Output = Result<bool, Self::Err>> + Send;

    /// Delete a forgotten fact's text too.
    fn erase_forgotten(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
    ) -> impl Future<Output = Result<bool, Self::Err>> + Send;

    /// Close a topic, or open it again.
    fn set_topic_closed(
        &self,
        user_id: &RoxUserIdStr<'_>,
        topic: Topic,
        closed: bool,
    ) -> impl Future<Output = Result<bool, Self::Err>> + Send;

    /// Store what the person said about a wrong prediction. When the fact no
    /// longer holds, it becomes a weak guess.
    fn explain(
        &self,
        user_id: &RoxUserIdStr<'_>,
        prediction_id: Uuid,
        explanation: Explanation,
    ) -> impl Future<Output = Result<bool, Self::Err>> + Send;
}

/// Inbound service port: the profile API used by drivers. Only the person
/// themselves and the assistant that works for them call it.
pub trait PersonProfileService: Send + Sync + 'static {
    /// The profile at a glance, or that it is off.
    fn state(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> impl Future<Output = Result<ProfileState, PersonProfileError>> + Send;

    /// Switch the profile on, or change what it may learn from.
    fn start(
        &self,
        user_id: &RoxUserIdStr<'_>,
        start: Start,
    ) -> impl Future<Output = Result<ProfileState, PersonProfileError>> + Send;

    /// Delete the profile and everything in it.
    fn stop(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> impl Future<Output = Result<(), PersonProfileError>> + Send;

    /// Every fact, forgotten fact and closed topic.
    fn facts(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> impl Future<Output = Result<Facts, PersonProfileError>> + Send;

    /// One fact with its evidence, history and predictions.
    fn fact(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
    ) -> impl Future<Output = Result<FactDetail, PersonProfileError>> + Send;

    /// Agree with a fact, or rewrite it as `text`.
    fn confirm(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
        text: Option<String>,
    ) -> impl Future<Output = Result<FactDetail, PersonProfileError>> + Send;

    /// Store what the person said about themselves. `key` names the answer: a
    /// repeated call with the same key changes nothing.
    fn tell(
        &self,
        user_id: &RoxUserIdStr<'_>,
        topic: Topic,
        text: String,
        key: String,
    ) -> impl Future<Output = Result<(), PersonProfileError>> + Send;

    /// Forget a fact for good.
    fn forget(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
    ) -> impl Future<Output = Result<(), PersonProfileError>> + Send;

    /// Delete a forgotten fact's text too. The app may then learn it again.
    fn erase_forgotten(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
    ) -> impl Future<Output = Result<(), PersonProfileError>> + Send;

    /// Close a topic, so that the app neither asks nor learns about it, or
    /// open it again.
    fn set_topic_closed(
        &self,
        user_id: &RoxUserIdStr<'_>,
        topic: Topic,
        closed: bool,
    ) -> impl Future<Output = Result<(), PersonProfileError>> + Send;

    /// Say why a prediction was wrong.
    fn explain(
        &self,
        user_id: &RoxUserIdStr<'_>,
        prediction_id: Uuid,
        explanation: Explanation,
    ) -> impl Future<Output = Result<(), PersonProfileError>> + Send;

    /// What an assistant may know before it works with the person, and what it
    /// may ask. Empty while the profile is off.
    fn briefing(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> impl Future<Output = Result<Briefing, PersonProfileError>> + Send;
}
