//! Domain models of a person's living profile.

#[cfg(test)]
mod test;

use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use strum::{AsRefStr, Display, EnumIter, EnumString};
use uuid::Uuid;

/// The most facts one profile keeps, forgotten ones included.
pub const MAX_FACTS: usize = 600;
/// The longest fact, in characters.
pub const MAX_TEXT_CHARS: usize = 280;
/// The longest description of a piece of evidence, in characters.
pub const MAX_EVIDENCE_CHARS: usize = 200;
/// The longest answer key, in bytes.
pub const MAX_ANSWER_KEY_BYTES: usize = 128;
/// How far back predictions count towards accuracy.
pub const ACCURACY_WINDOW: Duration = Duration::days(30);

/// What a guess loses nothing for not being supported again.
const STEADY_FOR: Duration = Duration::days(14);
/// After [`STEADY_FOR`], a guess loses one point in this many days.
const DAYS_PER_POINT: i64 = 3;
/// A guess never fades below this.
const FADED: u8 = 10;

/// One of the twelve areas of a profile.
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
    AsRefStr,
    Display,
    EnumIter,
    EnumString,
    utoipa::ToSchema,
)]
#[serde(rename_all = "camelCase")]
#[strum(serialize_all = "camelCase")]
#[schema(as = LivingProfileArea)]
pub enum Area {
    /// Role, company and responsibility.
    Work,
    /// What the person wants to reach.
    Goals,
    /// What they are working on.
    Projects,
    /// Who they work with, from their own side only.
    People,
    /// When they do what.
    Rhythm,
    /// How they write.
    Voice,
    /// How they choose.
    Decisions,
    /// How they want to be worked with.
    Rules,
    /// What they are good at.
    Skills,
    /// What they use.
    Tools,
    /// What they promised and wait for.
    Promises,
    /// What they follow and learn.
    Interests,
}

macro_rules! topics {
    ($($area:ident { $($topic:ident => $meaning:literal),+ $(,)? })+) => {
        /// A question about the person that facts answer, inside one [`Area`].
        /// The stored names never change.
        #[derive(
            Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize,
            AsRefStr, Display, EnumIter, EnumString, utoipa::ToSchema,
        )]
        #[serde(rename_all = "camelCase")]
        #[strum(serialize_all = "camelCase")]
        #[schema(as = LivingProfileTopic)]
        pub enum Topic {
            $($(#[doc = $meaning] $topic,)+)+
        }

        impl Topic {
            /// The area the topic is in.
            pub fn area(self) -> Area {
                match self { $($(Self::$topic)|+ => Area::$area,)+ }
            }

            /// What a fact in this topic says, for the model that writes facts.
            pub fn meaning(self) -> &'static str {
                match self { $($(Self::$topic => $meaning,)+)+ }
            }
        }
    };
}

// The order is the order gaps are offered in: what changes the assistant's
// work the most comes first within an area.
topics! {
    Work {
        WorkRole => "Their role and position",
        WorkCompany => "What their company or team does",
        WorkResponsibility => "What they answer for, and what they do not",
        WorkCustomers => "Who they do the work for",
    }
    Goals {
        GoalsQuarter => "What they want to reach in the coming months",
        GoalsWeek => "What matters to them this week",
        GoalsYear => "What they want to reach this year or later",
        GoalsAvoid => "What they try to avoid or do less of",
    }
    Projects {
        ProjectsCurrent => "What they are working on now and their part in it",
        ProjectsDeadlines => "Deadlines they work towards",
        ProjectsRisks => "What holds their projects back",
        ProjectsNext => "The next step in a project",
    }
    People {
        PeopleClosest => "Who they work with most, and on what",
        PeopleSubjects => "What they turn to a colleague for",
        PeopleChannels => "Where they talk with whom",
        PeopleReplies => "How fast and to whom they answer first",
    }
    Rhythm {
        RhythmFocus => "When they do demanding work",
        RhythmMeetings => "When they meet and when they do not",
        RhythmMail => "When they deal with mail and messages",
        RhythmRest => "When they rest and must not be disturbed",
    }
    Voice {
        VoiceTone => "The tone they write in",
        VoiceLength => "How long and how structured their texts are",
        VoiceWords => "Words they use and words they avoid",
        VoiceAudiences => "How their writing differs by reader",
    }
    Decisions {
        DecisionsCriteria => "What they weigh when they choose",
        DecisionsAdvisers => "Whom they ask before deciding",
        DecisionsSpeed => "How fast they decide and what slows them",
        DecisionsSettled => "What they have already decided",
    }
    Rules {
        RulesWithoutAsking => "What an assistant may do without asking them",
        RulesAskFirst => "What they want to be asked about first",
        RulesNever => "What must never be done for them",
        RulesAnswers => "How they want answers to look",
    }
    Skills {
        SkillsStrong => "What they are good at",
        SkillsGrowing => "What they are learning to do",
        SkillsDelegated => "What they hand to others or to agents",
    }
    Tools {
        ToolsDaily => "Tools they use every day, and for what",
        ToolsOccasional => "Tools they use now and then",
        ToolsDropped => "Tools they stopped using",
    }
    Promises {
        PromisesOwed => "What they promised to others, and by when",
        PromisesAwaited => "What others promised to them",
    }
    Interests {
        InterestsReading => "Subjects they read and save things about",
        InterestsLearning => "Subjects they study",
        InterestsFollowing => "News and changes they keep an eye on",
    }
}

/// A part of the app or a connected service a profile learns from.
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
    AsRefStr,
    Display,
    EnumIter,
    EnumString,
    utoipa::ToSchema,
)]
#[serde(rename_all = "camelCase")]
#[strum(serialize_all = "camelCase")]
#[schema(as = LivingProfileSource)]
pub enum Source {
    /// Tasks, projects and logged time.
    Tasks,
    /// The person's calendars.
    Calendar,
    /// Names of the documents they write.
    Documents,
    /// What they ask agents to do.
    Agents,
    /// Their own pull requests and reviews.
    Github,
    /// Their own messages.
    Chats,
    /// Mail they sent.
    Mail,
    /// What the person said about themselves. Always on.
    Person,
}

/// Whether the person has agreed with a fact.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    Serialize,
    Deserialize,
    AsRefStr,
    EnumString,
    utoipa::ToSchema,
)]
#[serde(rename_all = "camelCase")]
#[strum(serialize_all = "camelCase")]
#[schema(as = LivingProfileFactStatus)]
pub enum FactStatus {
    /// Concluded from what the person does.
    Guess,
    /// The person said it or agreed with it.
    Confirmed,
}

/// One thing known about the person.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileFact)]
pub struct Fact {
    /// The fact.
    pub id: Uuid,
    /// Its topic.
    pub topic: Topic,
    /// The area its topic is in.
    pub area: Area,
    /// What is known, one sentence addressed to the person.
    pub text: String,
    /// Whether the person agreed with it.
    pub status: FactStatus,
    /// How sure the app is, from 0 to 100. A guess nothing supports fades.
    pub confidence: u8,
    /// Where its evidence comes from.
    pub sources: Vec<Source>,
    /// When it was first noticed.
    pub noticed_at: DateTime<Utc>,
    /// The last time something supported it.
    pub supported_at: DateTime<Utc>,
}

impl Fact {
    /// The fact as it stands at `now`: a guess loses confidence while nothing
    /// supports it.
    pub(crate) fn at(mut self, now: DateTime<Utc>) -> Self {
        if self.status == FactStatus::Guess {
            let unsupported = (now - self.supported_at - STEADY_FOR).num_days().max(0);
            let lost = u8::try_from(unsupported / DAYS_PER_POINT).unwrap_or(u8::MAX);
            let faded = self.confidence.saturating_sub(lost).max(FADED);
            self.confidence = self.confidence.min(faded);
        }
        self
    }
}

/// What a fact rests on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileEvidence)]
pub struct Evidence {
    /// Where it was seen.
    pub source: Source,
    /// What the person did or said, in short.
    pub text: String,
    /// When.
    pub observed_at: DateTime<Utc>,
}

/// How a fact changed.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    Serialize,
    Deserialize,
    AsRefStr,
    EnumString,
    utoipa::ToSchema,
)]
#[serde(rename_all = "camelCase")]
#[strum(serialize_all = "camelCase")]
#[schema(as = LivingProfileChange)]
pub enum Change {
    /// First concluded.
    Noticed,
    /// Supported again.
    Strengthened,
    /// The person did something that speaks against it.
    Weakened,
    /// The app put it more precisely.
    Refined,
    /// The person said it is right.
    Confirmed,
    /// The person rewrote it.
    Corrected,
    /// The person told it themselves.
    Told,
}

/// One change of a fact.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileHistoryEntry)]
pub struct HistoryEntry {
    /// What changed.
    pub change: Change,
    /// How sure the app was after it.
    pub confidence: u8,
    /// When.
    pub changed_at: DateTime<Utc>,
}

/// Whether the person did what was expected.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    Serialize,
    Deserialize,
    AsRefStr,
    EnumString,
    utoipa::ToSchema,
)]
#[serde(rename_all = "camelCase")]
#[strum(serialize_all = "camelCase")]
#[schema(as = LivingProfileOutcome)]
pub enum Outcome {
    /// Not known yet.
    Open,
    /// They did.
    Hit,
    /// They did something else.
    Miss,
    /// There was no occasion for it.
    Unclear,
}

/// What the person says about a wrong prediction.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    Serialize,
    Deserialize,
    AsRefStr,
    EnumString,
    utoipa::ToSchema,
)]
#[serde(rename_all = "camelCase")]
#[strum(serialize_all = "camelCase")]
#[schema(as = LivingProfileExplanation)]
pub enum Explanation {
    /// The fact still holds.
    Exception,
    /// The fact no longer holds.
    Changed,
}

/// Something the app expects the person to do, because of a fact.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfilePrediction)]
pub struct Prediction {
    /// The prediction.
    pub id: Uuid,
    /// The fact it rests on.
    pub fact_id: Uuid,
    /// The topic of that fact.
    pub topic: Topic,
    /// The area of that topic.
    pub area: Area,
    /// The sources of that fact.
    pub sources: Vec<Source>,
    /// What is expected.
    pub text: String,
    /// When it was made.
    pub made_at: DateTime<Utc>,
    /// When it can be judged.
    pub due_at: DateTime<Utc>,
    /// Whether it came true.
    pub outcome: Outcome,
    /// What the person did instead or as expected, in short.
    pub outcome_text: Option<String>,
    /// When it was judged.
    pub checked_at: Option<DateTime<Utc>>,
    /// What the person said about a miss.
    pub explanation: Option<Explanation>,
}

/// What the person allows, and how far the app has read.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileSettings)]
pub struct Settings {
    /// The parts of the app the profile learns from.
    pub sources: Vec<Source>,
    /// When the person switched the profile on.
    pub started_at: DateTime<Utc>,
    /// The last time the app read them. Empty until the first read.
    pub last_read_at: Option<DateTime<Utc>>,
}

/// What a person chooses when switching the profile on.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileStart)]
pub struct Start {
    /// The parts of the app the profile may learn from.
    pub sources: Vec<Source>,
    /// The person's time zone, as an IANA name.
    pub time_zone: String,
    /// The language to write facts in, as a BCP 47 tag.
    pub language: String,
}

/// How many predictions came true.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileAccuracy)]
pub struct Accuracy {
    /// Predictions that came true.
    pub hits: u32,
    /// Predictions that were judged.
    pub checked: u32,
}

/// How much the app understands. Each level opens something for the person.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, EnumIter, utoipa::ToSchema,
)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileLevel)]
pub enum Level {
    /// Knows who the person is.
    Acquaintance,
    /// Knows when and how they do things.
    Habits,
    /// Sees what depends on what.
    Connections,
    /// Expects what comes next.
    Foresight,
    /// Can be relied on.
    Trust,
}

/// The level, and what is missing to the next one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileUnderstanding)]
pub struct Understanding {
    /// The level reached.
    pub level: Level,
    /// More facts needed for the next level.
    pub facts_to_next: u32,
    /// More true predictions needed for the next level.
    pub hits_to_next: u32,
}

/// Progress in one area.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileAreaProgress)]
pub struct AreaProgress {
    /// The area.
    pub area: Area,
    /// Facts known.
    pub facts: u32,
    /// Facts the person agreed with.
    pub confirmed: u32,
    /// The average confidence of its facts, from 0 to 100.
    pub confidence: u8,
    /// Topics nothing is known about, most useful first. Closed ones are left
    /// out.
    pub gaps: Vec<Topic>,
    /// Predictions of the last 30 days.
    pub accuracy: Accuracy,
}

/// What one source gave.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileSourceProgress)]
pub struct SourceProgress {
    /// The source.
    pub source: Source,
    /// Whether the profile learns from it now.
    pub enabled: bool,
    /// Facts it supports, by area. Areas without facts are left out.
    pub areas: Vec<AreaCount>,
    /// Predictions of the last 30 days that rest on it.
    pub accuracy: Accuracy,
}

/// A number of facts in an area.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileAreaCount)]
pub struct AreaCount {
    /// The area.
    pub area: Area,
    /// Facts.
    pub facts: u32,
}

/// Facts known at the end of a week.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileWeekCount)]
pub struct WeekCount {
    /// The end of the week.
    pub until: DateTime<Utc>,
    /// Facts noticed before it.
    pub facts: u32,
}

/// The whole profile at a glance.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileOverview)]
pub struct Overview {
    /// What the person allows.
    pub settings: Settings,
    /// Facts known.
    pub facts: u32,
    /// Predictions of the last 30 days.
    pub accuracy: Accuracy,
    /// How much the app understands.
    pub understanding: Understanding,
    /// All twelve areas, in their fixed order.
    pub areas: Vec<AreaProgress>,
    /// Every source, in its fixed order.
    pub sources: Vec<SourceProgress>,
    /// How the profile grew, oldest first.
    pub growth: Vec<WeekCount>,
    /// The latest predictions, newest first.
    pub predictions: Vec<Prediction>,
}

/// A person's profile, or that it is off.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileState)]
pub struct ProfileState {
    /// The profile; empty while the person has not switched it on.
    pub profile: Option<Overview>,
}

/// Everything about one fact.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileFactDetail)]
pub struct FactDetail {
    /// The fact.
    pub fact: Fact,
    /// What it rests on, newest first.
    pub evidence: Vec<Evidence>,
    /// How it changed, newest first.
    pub history: Vec<HistoryEntry>,
    /// What was expected because of it, newest first.
    pub predictions: Vec<Prediction>,
}

/// A fact the person told the app to forget. Its text is kept only so that the
/// app does not conclude it again.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileForgottenFact)]
pub struct ForgottenFact {
    /// The fact.
    pub id: Uuid,
    /// Its topic.
    pub topic: Topic,
    /// What was known.
    pub text: String,
}

/// The facts of a profile and what it must leave alone.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(as = LivingProfileFacts)]
pub struct Facts {
    /// What is known, by topic.
    pub facts: Vec<Fact>,
    /// What the person told the app to forget.
    pub forgotten: Vec<ForgottenFact>,
    /// Topics the app neither asks nor learns about.
    pub closed_topics: Vec<Topic>,
}

/// What an assistant may know before it works with the person.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Briefing {
    /// What is known. Empty while the profile is off.
    pub facts: Vec<Fact>,
    /// What is worth asking about, most useful first.
    pub gaps: Vec<Topic>,
}

/// Errors returned by the profile service.
#[derive(Debug, thiserror::Error)]
pub enum PersonProfileError {
    /// The request is not one the app could have made.
    #[error("invalid profile request: {0}")]
    Invalid(&'static str),
    /// The profile is off, or has no such fact or prediction.
    #[error("there is no such profile entry")]
    NotFound,
    /// The profile keeps no more facts.
    #[error("the profile is full")]
    Full,
    /// Any other internal error.
    #[error("internal profile error: {0:?}")]
    Internal(rootcause::Report),
}

impl PersonProfileError {
    /// What went wrong, without words that could quote the person.
    pub(crate) fn kind(&self) -> &'static str {
        match self {
            Self::Invalid(reason) => reason,
            Self::NotFound => "not found",
            Self::Full => "full",
            Self::Internal(_) => "internal",
        }
    }
}
