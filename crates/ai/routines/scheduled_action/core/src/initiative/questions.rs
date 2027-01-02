//! What a bot asks its owner about themselves, seldom, to work for them better.
//!
//! It asks only while it knows where to keep the answer: in the owner's living
//! profile, which they switch on themselves ([`OwnerProfile`]). A question
//! comes out of something the bot just looked at and is about one of the
//! profile's topics that nothing is known of. Each topic is asked about once,
//! answered or not.
//!
//! The answer is kept in the profile alone. Switching the profile off deletes
//! the questions too.

use std::sync::Arc;

use anyhow::Result;
use bot_id::BotId;
use chrono::{DateTime, Duration, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use rox_uuid::Uuid;
use serde::{Deserialize, Serialize};
use strum::{AsRefStr, EnumString};
use utoipa::ToSchema;

use super::InitiativeError;
use super::answers::in_person;
use super::proposals::{inert_line, one_line};
use crate::models::Requester;

#[cfg(test)]
pub(super) mod test;

/// The most questions an owner gets in a day, from all their bots together.
pub const QUESTIONS_A_DAY: i64 = 1;
/// The most in seven days.
pub const QUESTIONS_A_WEEK: i64 = 3;
/// How many topics a bot may choose from, those most worth asking first.
const MOST_GAPS: usize = 12;
/// The longest question, in characters. With a short answer it fits in a fact.
const LONGEST_QUESTION: usize = 140;
/// The longest reason.
const LONGEST_REASON: usize = 200;
/// The longest answer to choose.
const LONGEST_OPTION: usize = 60;
/// The fewest and the most answers to choose from.
const OPTIONS: std::ops::RangeInclusive<usize> = 2..=4;
/// The longest thing a profile keeps, in characters.
pub const LONGEST_ANSWER: usize = 280;

/// Something known about an owner.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KnownFact {
    /// What, in one sentence.
    pub text: String,
    /// Whether they said or confirmed it. Otherwise it is a guess.
    pub confirmed: bool,
}

/// Something not known about an owner yet.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Gap {
    /// The profile's name of the topic.
    pub topic: String,
    /// What an answer would say.
    pub about: String,
}

/// What a bot may know of its owner before it looks around.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Understanding {
    /// What is known, the surest first.
    pub facts: Vec<KnownFact>,
    /// What it may ask about, the most useful first. Empty when it may ask
    /// nothing now.
    pub gaps: Vec<Gap>,
}

/// What became of something an owner said about themselves.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Remembered {
    /// It is in their profile.
    Kept,
    /// Their profile is off.
    Off,
    /// Their profile holds no more.
    Full,
}

/// Owners' living profiles.
#[async_trait::async_trait]
pub trait OwnerProfile: Send + Sync + 'static {
    /// What is known of `owner` and what isn't. Nothing of either while their
    /// profile is off.
    async fn understanding(&self, owner: &RoxUserIdStr<'static>) -> Result<Understanding>;

    /// Keep what `owner` said on `topic`. Repeating it for the same `question`
    /// changes nothing.
    async fn remember(
        &self,
        owner: &RoxUserIdStr<'static>,
        topic: &str,
        said: String,
        question: Uuid,
    ) -> Result<Remembered>;

    /// Neither ask nor learn about `topic` any more. Says whether the profile
    /// is on.
    async fn close_topic(&self, owner: &RoxUserIdStr<'static>, topic: &str) -> Result<bool>;
}

/// A question of a bot to its owner, as plain text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Question {
    /// The profile's topic an answer belongs to.
    pub topic: String,
    /// The question itself.
    pub text: String,
    /// What made the bot ask.
    pub reason: String,
    /// Answers to choose from.
    pub options: Vec<String>,
}

impl Question {
    /// It with each part on one line, or `None` when it isn't about one of
    /// `gaps` or doesn't fit.
    pub(super) fn tidied(self, gaps: &[Gap]) -> Option<Self> {
        let asked = gaps.iter().any(|gap| gap.topic == self.topic);
        let text = plain_line(&self.text, LONGEST_QUESTION)?;
        let reason = plain_line(&self.reason, LONGEST_REASON)?;
        let mut options: Vec<String> = Vec::new();
        for option in &self.options {
            let option = plain_line(option, LONGEST_OPTION)?;
            if !options.contains(&option) {
                options.push(option);
            }
        }
        (asked && OPTIONS.contains(&options.len())).then_some(Self {
            topic: self.topic,
            text,
            reason,
            options,
        })
    }

    /// The question and its reason fit for a message: nothing in them loads by
    /// itself.
    pub fn shown(&self) -> [String; 2] {
        [inert_line(&self.text), inert_line(&self.reason)]
    }
}

/// `text` on one line, unless it is empty or longer than `longest`.
fn plain_line(text: &str, longest: usize) -> Option<String> {
    // Postgres holds no U+0000.
    let line = one_line(&text.replace('\0', " "));
    (!line.is_empty() && line.chars().count() <= longest).then_some(line)
}

/// What an owner was asked lately, by all their bots.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Asked {
    /// The topics they were ever asked about.
    pub topics: Vec<String>,
    /// How many questions they got since their day started.
    pub today: i64,
    /// How many in the last seven days.
    pub this_week: i64,
    /// Whether one of the last seven days still waits for an answer.
    pub waiting: bool,
}

impl Asked {
    /// Whether another question is welcome now. While one waits, none is.
    pub const fn welcomes_another(&self) -> bool {
        !self.waiting && self.today < QUESTIONS_A_DAY && self.this_week < QUESTIONS_A_WEEK
    }
}

/// When the seven days that end now started, for an owner whose day started
/// at `today`.
pub fn week_start(today: DateTime<Utc>) -> DateTime<Utc> {
    today - Duration::days(6)
}

/// What became of a question.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema, AsRefStr, EnumString,
)]
#[serde(rename_all = "snake_case")]
#[strum(serialize_all = "snake_case")]
pub enum QuestionState {
    /// Its owner didn't answer yet.
    Open,
    /// They answered; the answer is in their profile.
    Answered,
    /// They don't want to be asked about this.
    Closed,
}

/// A question a bot asked its owner.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AskedQuestion {
    /// Its id.
    #[schema(value_type = String, format = Uuid)]
    pub id: Uuid,
    /// The message in the bot's chat that shows it.
    #[schema(value_type = String, format = Uuid)]
    pub message_id: Uuid,
    /// The topic of the living profile an answer belongs to.
    pub topic: String,
    /// The question, as plain text.
    pub text: String,
    /// Answers to choose from, as plain text.
    pub options: Vec<String>,
    /// What became of it.
    pub state: QuestionState,
}

/// An owner's answer to a question of their bot.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(tag = "answer", rename_all = "snake_case", deny_unknown_fields)]
pub enum QuestionAnswer {
    /// Keep this in their living profile.
    Tell {
        /// One of the options or their own words, up to 280 characters.
        text: String,
    },
    /// Don't ask about this again. The profile learns nothing about it either.
    Close {},
}

/// A question about to be asked.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewQuestion {
    /// Its id.
    pub id: Uuid,
    /// The message that will show it.
    pub message_id: Uuid,
    /// What is asked.
    pub question: Question,
    /// When.
    pub at: DateTime<Utc>,
}

/// Keeps what bots asked. Only personal bots that weren't deleted are found.
#[async_trait::async_trait]
pub trait QuestionStore: Send + Sync + 'static {
    /// What `owner`, whose day started at `today`, was asked.
    async fn asked(&self, owner: &RoxUserIdStr<'static>, today: DateTime<Utc>) -> Result<Asked>;

    /// Keep that `bot` asks `new`, unless meanwhile the owner's profile was
    /// switched off, another question came or its topic was asked about. Says
    /// whether it did.
    async fn take(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
        new: &NewQuestion,
        today: DateTime<Utc>,
    ) -> Result<bool>;

    /// Forget a question that could not be asked.
    async fn give_back(&self, question: Uuid) -> Result<()>;

    /// What `owner`'s bot asked, the newest first. `None` when they have no
    /// such bot.
    async fn recent(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
    ) -> Result<Option<Vec<AskedQuestion>>>;

    /// One question one of `owner`'s bots asked.
    async fn find(
        &self,
        owner: &RoxUserIdStr<'static>,
        question: Uuid,
    ) -> Result<Option<AskedQuestion>>;

    /// Keep what became of it, unless it isn't open. Says whether it did.
    async fn settle(&self, question: Uuid, state: QuestionState) -> Result<bool>;
}

/// What a bot needs to know its owner and to ask them.
#[derive(Clone)]
pub struct Questions {
    /// What was asked.
    pub(super) store: Arc<dyn QuestionStore>,
    /// Where the answers are kept.
    pub(super) profile: Arc<dyn OwnerProfile>,
}

impl Questions {
    /// Keep questions in `store` and answers in `profile`.
    pub fn new(store: Arc<dyn QuestionStore>, profile: Arc<dyn OwnerProfile>) -> Self {
        Self { store, profile }
    }

    /// What a bot may know of `owner` and ask them now.
    pub(super) async fn understanding(
        &self,
        owner: &RoxUserIdStr<'static>,
        today: DateTime<Utc>,
    ) -> Result<Understanding> {
        let mut known = self.profile.understanding(owner).await?;
        if known.gaps.is_empty() {
            return Ok(known);
        }
        let asked = self.store.asked(owner, today).await?;
        if asked.welcomes_another() {
            known.gaps.retain(|gap| !asked.topics.contains(&gap.topic));
            known.gaps.truncate(MOST_GAPS);
        } else {
            known.gaps.clear();
        }
        Ok(known)
    }

    /// What `owner`'s bot asked.
    pub async fn recent(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
    ) -> Result<Vec<AskedQuestion>> {
        let found = self.store.recent(owner, bot).await?;
        found.ok_or_else(|| InitiativeError::UnknownBot.into())
    }

    /// Answer a question. Only a person does: a bot would otherwise tell the
    /// profile what it made up.
    #[tracing::instrument(name = "bot_initiative.answer_question", skip_all, fields(question_id = %question), err)]
    pub async fn answer(
        &self,
        requester: Requester,
        owner: &RoxUserIdStr<'static>,
        question: Uuid,
        answer: QuestionAnswer,
    ) -> Result<AskedQuestion> {
        in_person(requester)?;
        let found = self.store.find(owner, question).await?;
        let mut found = found.ok_or(InitiativeError::UnknownQuestion)?;
        if found.state != QuestionState::Open {
            return Err(InitiativeError::AnsweredAlready.into());
        }
        // The profile first: a repeated answer changes nothing there, and an
        // answer that was marked but not kept would be lost.
        let state = match answer {
            QuestionAnswer::Tell { text } => {
                let said = said(&found.text, &text).ok_or(InitiativeError::UnfitAnswer)?;
                let kept = self.profile.remember(owner, &found.topic, said, question);
                match kept.await? {
                    Remembered::Kept => QuestionState::Answered,
                    Remembered::Off => return Err(InitiativeError::UnknownQuestion.into()),
                    Remembered::Full => return Err(InitiativeError::ProfileFull.into()),
                }
            }
            QuestionAnswer::Close {} => {
                if !self.profile.close_topic(owner, &found.topic).await? {
                    return Err(InitiativeError::UnknownQuestion.into());
                }
                QuestionState::Closed
            }
        };
        if !self.store.settle(question, state).await? {
            return Err(InitiativeError::AnsweredAlready.into());
        }
        found.state = state;
        Ok(found)
    }
}

/// What the profile keeps of `answer` to `question`: both, since a short answer
/// says nothing alone, or the answer when both don't fit.
fn said(question: &str, answer: &str) -> Option<String> {
    let answer = plain_line(answer, LONGEST_ANSWER)?;
    Some(plain_line(&format!("{question} {answer}"), LONGEST_ANSWER).unwrap_or(answer))
}
