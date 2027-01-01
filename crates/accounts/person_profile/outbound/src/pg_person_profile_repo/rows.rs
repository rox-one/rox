//! Stored rows and the domain models they become.
//!
//! A topic or source this version does not know was stored by a newer one that
//! was rolled back: it is left out instead of failing the whole profile.

use std::str::FromStr;

use chrono::{DateTime, Utc};
use person_profile_core::models::{
    Evidence, Fact, Facts, ForgottenFact, HistoryEntry, Prediction, Source, Topic,
};
use uuid::Uuid;

const FORGOTTEN: &str = "forgotten";

/// A row of `person_profile_fact`.
pub(super) struct FactRow {
    pub id: Uuid,
    pub topic: String,
    pub text: String,
    pub status: String,
    pub confidence: i16,
    pub sources: Vec<String>,
    pub noticed_at: DateTime<Utc>,
    pub supported_at: DateTime<Utc>,
}

/// A row of `person_profile_evidence`.
pub(super) struct EvidenceRow {
    pub source: String,
    pub text: String,
    pub observed_at: DateTime<Utc>,
}

/// A row of `person_profile_history`.
pub(super) struct HistoryRow {
    pub change: String,
    pub confidence: i16,
    pub changed_at: DateTime<Utc>,
}

/// A row of `person_profile_prediction` with its fact's topic and sources.
pub(super) struct PredictionRow {
    pub id: Uuid,
    pub fact_id: Uuid,
    pub topic: String,
    pub sources: Vec<String>,
    pub text: String,
    pub made_at: DateTime<Utc>,
    pub due_at: DateTime<Utc>,
    pub outcome: String,
    pub outcome_text: Option<String>,
    pub checked_at: Option<DateTime<Utc>>,
    pub explanation: Option<String>,
}

fn stored<T>(value: &str) -> Result<T, sqlx::Error>
where
    T: FromStr,
    T::Err: std::error::Error + Send + Sync + 'static,
{
    value
        .parse()
        .map_err(|error| sqlx::Error::Decode(Box::new(error)))
}

fn percent(value: i16) -> Result<u8, sqlx::Error> {
    u8::try_from(value).map_err(|error| sqlx::Error::Decode(Box::new(error)))
}

/// The sources this version knows, in their fixed order.
pub(super) fn sources(names: &[String]) -> Vec<Source> {
    let mut sources: Vec<Source> = names.iter().filter_map(|name| name.parse().ok()).collect();
    sources.sort_unstable();
    sources
}

impl FactRow {
    /// The fact, unless its topic is not known.
    pub(super) fn known(self) -> Result<Option<Fact>, sqlx::Error> {
        let Ok(topic) = self.topic.parse::<Topic>() else {
            return Ok(None);
        };

        Ok(Some(Fact {
            id: self.id,
            topic,
            area: topic.area(),
            text: self.text,
            status: stored(&self.status)?,
            confidence: percent(self.confidence)?,
            sources: sources(&self.sources),
            noticed_at: self.noticed_at,
            supported_at: self.supported_at,
        }))
    }
}

/// All facts of a profile, the forgotten ones apart.
pub(super) fn facts(rows: Vec<FactRow>, closed: &[String]) -> Result<Facts, sqlx::Error> {
    let (forgotten, known): (Vec<_>, Vec<_>) =
        rows.into_iter().partition(|row| row.status == FORGOTTEN);

    Ok(Facts {
        facts: known
            .into_iter()
            .filter_map(|row| row.known().transpose())
            .collect::<Result<_, _>>()?,
        forgotten: forgotten
            .into_iter()
            .filter_map(|row| {
                Some(ForgottenFact {
                    id: row.id,
                    topic: row.topic.parse().ok()?,
                    text: row.text,
                })
            })
            .collect(),
        closed_topics: closed
            .iter()
            .filter_map(|topic| topic.parse().ok())
            .collect(),
    })
}

pub(super) fn evidence(rows: Vec<EvidenceRow>) -> Vec<Evidence> {
    rows.into_iter()
        .filter_map(|row| {
            Some(Evidence {
                source: row.source.parse().ok()?,
                text: row.text,
                observed_at: row.observed_at,
            })
        })
        .collect()
}

pub(super) fn history(rows: Vec<HistoryRow>) -> Result<Vec<HistoryEntry>, sqlx::Error> {
    rows.into_iter()
        .map(|row| {
            Ok(HistoryEntry {
                change: stored(&row.change)?,
                confidence: percent(row.confidence)?,
                changed_at: row.changed_at,
            })
        })
        .collect()
}

pub(super) fn predictions(rows: Vec<PredictionRow>) -> Result<Vec<Prediction>, sqlx::Error> {
    rows.into_iter()
        .filter_map(|row| row.known().transpose())
        .collect()
}

impl PredictionRow {
    fn known(self) -> Result<Option<Prediction>, sqlx::Error> {
        let Ok(topic) = self.topic.parse::<Topic>() else {
            return Ok(None);
        };

        Ok(Some(Prediction {
            id: self.id,
            fact_id: self.fact_id,
            topic,
            area: topic.area(),
            sources: sources(&self.sources),
            text: self.text,
            made_at: self.made_at,
            due_at: self.due_at,
            outcome: stored(&self.outcome)?,
            outcome_text: self.outcome_text,
            checked_at: self.checked_at,
            explanation: self.explanation.as_deref().map(stored).transpose()?,
        }))
    }
}
