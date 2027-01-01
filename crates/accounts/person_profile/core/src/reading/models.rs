//! What one read of a profile takes and gives.

use std::collections::BTreeSet;

use chrono::{DateTime, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use uuid::Uuid;

use crate::models::{Change, Evidence, Outcome, Source, Topic};

/// Something the person did or said, as a source remembers it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Trace {
    /// Where it was seen.
    pub source: Source,
    /// When.
    pub at: DateTime<Utc>,
    /// The name of what the person worked on, or their own words. The person
    /// sees it as evidence.
    pub text: String,
    /// What they did with it, in the app's words; only the model sees it.
    pub detail: String,
}

/// How far a source has been read.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SourceCursor {
    /// The source.
    pub source: Source,
    /// Everything before this moment has been read.
    pub read_through: Option<DateTime<Utc>>,
}

/// One person's read, held until its lease ends.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Claim {
    /// Whose profile it is.
    pub user_id: RoxUserIdStr<'static>,
    /// The end of the lease, which also tells this claim from a later one.
    pub lease_until: DateTime<Utc>,
    /// When the read was due.
    pub due_at: DateTime<Utc>,
    /// The sources the person allows.
    pub sources: Vec<SourceCursor>,
    /// The person's time zone.
    pub time_zone: String,
    /// The language to write facts in.
    pub language: String,
    /// How often this read has failed.
    pub failed_reads: u8,
}

/// How a read ended.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Finished {
    /// When it was.
    pub read_at: DateTime<Utc>,
    /// The moment up to which was read. Before [`Self::read_at`] when there was
    /// more than one read takes.
    pub read_through: DateTime<Utc>,
    /// The sources that were read up to there.
    pub sources: Vec<Source>,
    /// When to read next.
    pub next_read_at: DateTime<Utc>,
}

/// A fact the read concluded.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewFact {
    /// Its id.
    pub id: Uuid,
    /// Its topic.
    pub topic: Topic,
    /// What it says.
    pub text: String,
    /// How sure the app is.
    pub confidence: u8,
    /// What it rests on; never empty.
    pub evidence: Vec<Evidence>,
}

/// A known fact the read found something about.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FactUpdate {
    /// The fact.
    pub fact_id: Uuid,
    /// The more precise text, if it got one.
    pub text: Option<String>,
    /// How sure the app is now.
    pub confidence: u8,
    /// What happened to it.
    pub change: Change,
    /// What speaks for the change; never empty.
    pub evidence: Vec<Evidence>,
}

/// Something the app will expect of the person.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewPrediction {
    /// Its id.
    pub id: Uuid,
    /// The fact it rests on, known or new.
    pub fact_id: Uuid,
    /// What is expected.
    pub text: String,
    /// When it can be judged.
    pub due_at: DateTime<Utc>,
}

/// Whether the person did what was expected.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Verdict {
    /// The prediction.
    pub prediction_id: Uuid,
    /// Whether it came true.
    pub outcome: Outcome,
    /// What showed it; empty when nothing did.
    pub shown_by: Option<Evidence>,
}

/// Everything one read changes.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Reading {
    /// New facts.
    pub facts: Vec<NewFact>,
    /// Changes of known guesses, one for each fact at most.
    pub updates: Vec<FactUpdate>,
    /// Judged predictions.
    pub verdicts: Vec<Verdict>,
    /// New predictions.
    pub predictions: Vec<NewPrediction>,
}

impl Reading {
    /// The reading without anything that rests on a source outside `allowed`:
    /// the person may have switched one off while the model was reading.
    /// Storage calls it under the profile's lock. Keeps at most `room` new
    /// facts.
    pub fn only(mut self, allowed: &[Source], room: usize) -> Self {
        let keep = |evidence: &mut Vec<Evidence>| {
            evidence.retain(|entry| allowed.contains(&entry.source));
            !evidence.is_empty()
        };
        // A text drawn from several sources can carry what the lost one said.
        let whole =
            |evidence: &[Evidence]| evidence.iter().all(|entry| allowed.contains(&entry.source));
        let mut dropped: BTreeSet<Uuid> = self.facts.iter().map(|fact| fact.id).collect();
        self.facts.retain(|fact| whole(&fact.evidence));
        self.facts.truncate(room);
        for fact in &self.facts {
            dropped.remove(&fact.id);
        }
        self.updates.retain_mut(|update| {
            if !whole(&update.evidence) {
                update.text = None;
            }
            keep(&mut update.evidence)
        });
        self.verdicts.retain(|verdict| {
            verdict
                .shown_by
                .as_ref()
                .is_none_or(|shown| allowed.contains(&shown.source))
        });
        self.predictions
            .retain(|prediction| !dropped.contains(&prediction.fact_id));
        self
    }
}
