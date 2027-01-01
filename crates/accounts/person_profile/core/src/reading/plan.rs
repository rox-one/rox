//! What the model is asked, and what its answer may change.
//!
//! The model names facts, predictions and traces by their number in the input.
//! Everything it says is checked against them: where a fact comes from is
//! taken from the traces it names, never from its words.

#[cfg(test)]
mod test;

use std::collections::{BTreeSet, HashMap, HashSet};
use std::fmt::Write;

use chrono::{DateTime, Duration, Utc};
use serde::Deserialize;
use strum::IntoEnumIterator;
use uuid::Uuid;

use crate::models::{
    Change, Evidence, Fact, FactStatus, MAX_EVIDENCE_CHARS, MAX_TEXT_CHARS, Outcome,
    PersonProfileError, Prediction, Topic,
};

use super::models::{FactUpdate, NewFact, NewPrediction, Reading, Trace, Verdict};
use super::ports::Known;

const PROMPT: &str = include_str!("prompt.md");

/// The most bytes of everything about the person in one read. The provider of
/// private calls counts a minute in tokens, question and answer together, and
/// refuses a question that is larger; three to four bytes are one.
const ROOM: usize = 8_500;
/// The parts of [`ROOM`] that what is already known may take. Traces get at
/// least the rest.
const KNOWN_ROOM: usize = 2_500;
const FORGOTTEN_ROOM: usize = 600;
const DUE_ROOM: usize = 1_200;
const OPEN_ROOM: usize = 600;
/// How many reads the traces of one day, or of the first month, may take. What
/// is older than the newest that fit is left out.
const MAX_PARTS: usize = 3;
/// How often a read that failed again takes half as many traces: the question
/// or the answer may have been too long.
const MAX_HALVINGS: u32 = 2;
/// What a line says beside its texts: number, names and time.
const LINE_BYTES: usize = 45;
/// The most characters of one trace.
const MAX_ONE_TRACE_CHARS: usize = 400;
/// The most characters about what the person did with it.
const MAX_DETAIL_CHARS: usize = 160;
/// The most new facts of one read.
const MAX_NEW_FACTS: usize = 12;
/// The most new predictions of one read.
const MAX_NEW_PREDICTIONS: usize = 3;
/// The most predictions that wait to be judged.
const MAX_OPEN_PREDICTIONS: usize = 9;
/// The most evidence one fact takes from one read.
const MAX_NEW_EVIDENCE: usize = 6;
/// A guess is never quite certain and never quite impossible.
const GUESS_RANGE: std::ops::RangeInclusive<u8> = 10..=95;
/// What support adds to a guess and what a trace against it takes away.
const SUPPORT: u8 = 6;
const DOUBT: u8 = 15;
/// Two texts on one topic that share this percentage of words say the same.
const SAME_PERCENT: usize = 60;

/// The model's instructions for a profile written in `language`.
pub(super) fn system_prompt(language: &str) -> String {
    format!("{PROMPT}\nLanguage of the profile: {language}\n")
}

/// The shape of the model's answer.
pub(super) fn schema() -> serde_json::Value {
    let topics: Vec<&str> = TOPICS.iter().map(AsRef::as_ref).collect();
    let numbers = serde_json::json!({ "type": "array", "items": { "type": "integer" } });
    serde_json::json!({
        "type": "object",
        "required": ["facts", "support", "against", "verdicts", "predictions"],
        "properties": {
            "facts": { "type": "array", "items": {
                "type": "object",
                "required": ["topic", "text", "confidence", "traces"],
                "properties": {
                    "topic": { "type": "string", "enum": topics },
                    "text": { "type": "string" },
                    "confidence": { "type": "integer", "minimum": 0, "maximum": 100 },
                    "traces": numbers
                }
            }},
            "support": { "type": "array", "items": {
                "type": "object",
                "required": ["fact", "traces"],
                "properties": {
                    "fact": { "type": "integer" },
                    "traces": numbers,
                    "text": { "type": ["string", "null"] }
                }
            }},
            "against": { "type": "array", "items": {
                "type": "object",
                "required": ["fact", "traces"],
                "properties": { "fact": { "type": "integer" }, "traces": numbers }
            }},
            "verdicts": { "type": "array", "items": {
                "type": "object",
                "required": ["prediction", "outcome"],
                "properties": {
                    "prediction": { "type": "integer" },
                    "outcome": { "type": "string", "enum": ["hit", "miss", "unclear"] },
                    "trace": { "type": ["integer", "null"] }
                }
            }},
            "predictions": { "type": "array", "items": {
                "type": "object",
                "required": ["text", "days"],
                "description": "Name either a known fact by its number or a new one by its place in `facts`, from 1.",
                "properties": {
                    "fact": { "type": ["integer", "null"] },
                    "newFact": { "type": ["integer", "null"] },
                    "text": { "type": "string" },
                    "days": { "type": "integer", "minimum": 1, "maximum": 7 }
                }
            }}
        }
    })
}

static TOPICS: std::sync::LazyLock<Vec<Topic>> =
    std::sync::LazyLock::new(|| Topic::iter().collect());

#[derive(Debug, Deserialize)]
struct Answer {
    facts: Vec<AnsweredFact>,
    support: Vec<Support>,
    against: Vec<Against>,
    verdicts: Vec<AnsweredVerdict>,
    predictions: Vec<AnsweredPrediction>,
}

#[derive(Debug, Deserialize)]
struct AnsweredFact {
    topic: Topic,
    text: String,
    confidence: u8,
    traces: Vec<usize>,
}

#[derive(Debug, Deserialize)]
struct Support {
    fact: usize,
    traces: Vec<usize>,
    #[serde(default)]
    text: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Against {
    fact: usize,
    traces: Vec<usize>,
}

#[derive(Debug, Deserialize)]
struct AnsweredVerdict {
    prediction: usize,
    outcome: Outcome,
    #[serde(default)]
    trace: Option<usize>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AnsweredPrediction {
    #[serde(default)]
    fact: Option<usize>,
    #[serde(default)]
    new_fact: Option<usize>,
    text: String,
    days: i64,
}

/// One read: what the model sees, in the order it is numbered.
pub(super) struct Plan {
    known: Known,
    /// The facts the model sees, as they stand now.
    shown: Vec<Fact>,
    /// The predictions to judge.
    due: Vec<Prediction>,
    traces: Vec<Trace>,
    /// When the first trace after them was, if some are left for the next read.
    rest_from: Option<DateTime<Utc>>,
    time_zone: chrono_tz::Tz,
    now: DateTime<Utc>,
}

/// `text` as one line of at most `limit` characters.
fn line(text: &str, limit: usize) -> String {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    match text.char_indices().nth(limit) {
        Some((end, _)) => format!("{}…", text[..end].trim_end()),
        None => text,
    }
}

/// The entry a model's number, which starts at 1, names.
fn numbered<T>(entries: &[T], number: usize) -> Option<&T> {
    entries.get(number.checked_sub(1)?)
}

fn words(text: &str) -> HashSet<String> {
    text.to_lowercase()
        .split(|letter: char| !letter.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .map(ToString::to_string)
        .collect()
}

/// Whether two texts say the same, in the same or nearly the same words.
fn same(one: &str, other: &str) -> bool {
    let (one, other) = (words(one), words(other));
    let shared = one.intersection(&other).count();
    let all = one.union(&other).count();
    shared * 100 >= all * SAME_PERCENT
}

/// The first of `lines` that fit into `room` bytes together, and the bytes
/// they take.
fn fitting<T>(lines: &[T], room: usize, text: impl Fn(&T) -> usize) -> (usize, usize) {
    let mut taken = 0;
    for (index, entry) in lines.iter().enumerate() {
        let bytes = text(entry) + LINE_BYTES;
        if taken + bytes > room {
            return (index, taken);
        }
        taken += bytes;
    }
    (lines.len(), taken)
}

fn trace_bytes(trace: &Trace) -> usize {
    trace.text.len() + trace.detail.len()
}

impl Plan {
    pub(super) fn new(
        known: Known,
        mut traces: Vec<Trace>,
        time_zone: chrono_tz::Tz,
        now: DateTime<Utc>,
        failed_reads: u32,
    ) -> Self {
        for trace in &mut traces {
            let masked = secret_masking::mask(&trace.text);
            trace.text = line(&masked.text, MAX_ONE_TRACE_CHARS);
            trace.detail = line(&trace.detail, MAX_DETAIL_CHARS);
        }
        traces.retain(|trace| !trace.text.is_empty());

        let mut shown: Vec<Fact> = known
            .facts
            .facts
            .iter()
            .map(|fact| fact.clone().at(now))
            .collect();
        let seen: HashSet<String> = traces.iter().flat_map(|trace| words(&trace.text)).collect();
        let mut facts_with: HashMap<String, usize> = HashMap::new();
        for word in shown.iter().flat_map(|fact| words(&fact.text)) {
            *facts_with.entry(word).or_default() += 1;
        }
        // What the traces may speak of comes first, then what is surest. A word
        // that many facts share says little about which one is meant.
        shown.sort_by_cached_key(|fact| {
            let named: usize = words(&fact.text)
                .intersection(&seen)
                .filter_map(|word| 1_000_usize.checked_div(*facts_with.get(word)?))
                .sum();
            std::cmp::Reverse((named, fact.confidence, fact.supported_at))
        });
        let (count, known_bytes) = fitting(&shown, KNOWN_ROOM, |fact| fact.text.len());
        shown.truncate(count);
        shown.sort_by_key(|fact| fact.topic);

        // One that does not fit stays open and is judged by the next read.
        let mut due: Vec<Prediction> = known
            .predictions
            .iter()
            .filter(|prediction| prediction.outcome == Outcome::Open && prediction.due_at <= now)
            .cloned()
            .collect();
        due.sort_by_key(|prediction| prediction.due_at);
        let (count, due_bytes) = fitting(&due, DUE_ROOM, |prediction| prediction.text.len());
        due.truncate(count);

        let room = ROOM - FORGOTTEN_ROOM - OPEN_ROOM - known_bytes - due_bytes;
        keep_newest(&mut traces, room * MAX_PARTS);
        let rest_from = part(&mut traces, room >> failed_reads.min(MAX_HALVINGS));
        if rest_from.is_some() {
            // What is expected is judged, and expected anew, by the read that
            // sees the newest traces.
            due.clear();
        }

        Self {
            rest_from,
            known,
            shown,
            due,
            traces,
            time_zone,
            now,
        }
    }

    /// Where the next read goes on, when the traces did not fit into this one.
    pub(super) fn rest_from(&self) -> Option<DateTime<Utc>> {
        self.rest_from
    }

    /// Whether there is nothing to ask the model about.
    pub(super) fn is_empty(&self) -> bool {
        self.traces.is_empty() && self.due.is_empty()
    }

    pub(super) fn traces(&self) -> usize {
        self.traces.len()
    }

    fn local(&self, at: DateTime<Utc>) -> String {
        at.with_timezone(&self.time_zone)
            .format("%a %Y-%m-%d %H:%M")
            .to_string()
    }

    /// What the model reads.
    pub(super) fn input(&self) -> String {
        let mut input = format!(
            "Now, where the person is: {}\n\n# Topics\n",
            self.local(self.now)
        );
        let closed = &self.known.facts.closed_topics;
        for topic in TOPICS.iter().filter(|topic| !closed.contains(topic)) {
            line_to(&mut input, format_args!("- {topic}: {}", topic.meaning()));
        }
        input.push_str("\n# Known facts\n");
        for (index, fact) in self.shown.iter().enumerate() {
            let status = fact.status.as_ref();
            line_to(
                &mut input,
                format_args!(
                    "{}. [{}, {status}, {}] {}",
                    index + 1,
                    fact.topic,
                    fact.confidence,
                    fact.text
                ),
            );
        }
        input.push_str("\n# Forgotten, never to be written again\n");
        let forgotten = &self.known.facts.forgotten;
        let (count, _) = fitting(forgotten, FORGOTTEN_ROOM, |fact| fact.text.len());
        for fact in forgotten.iter().take(count) {
            line_to(&mut input, format_args!("- {}", fact.text));
        }
        input.push_str("\n# Predictions to judge\n");
        for (index, prediction) in self.due.iter().enumerate() {
            line_to(
                &mut input,
                format_args!(
                    "{}. Made {}, until {}: {}",
                    index + 1,
                    self.local(prediction.made_at),
                    self.local(prediction.due_at),
                    prediction.text
                ),
            );
        }
        input.push_str("\n# Predictions still open\n");
        let open: Vec<&Prediction> = self.still_open().collect();
        let (count, _) = fitting(&open, OPEN_ROOM, |prediction| prediction.text.len());
        for prediction in open.iter().take(count) {
            line_to(&mut input, format_args!("- {}", prediction.text));
        }
        input.push_str("\n# Traces\n");
        for (index, trace) in self.traces.iter().enumerate() {
            line_to(
                &mut input,
                format_args!(
                    "{}. [{}, {}; {}] {}",
                    index + 1,
                    trace.source,
                    self.local(trace.at),
                    trace.detail,
                    trace.text
                ),
            );
        }
        input
    }

    fn still_open(&self) -> impl Iterator<Item = &Prediction> {
        self.known.predictions.iter().filter(|prediction| {
            prediction.outcome == Outcome::Open && prediction.due_at > self.now
        })
    }

    fn evidence(&self, numbers: &[usize]) -> Vec<Evidence> {
        let numbers: BTreeSet<usize> = numbers.iter().copied().collect();
        // The newest traces carry the highest numbers.
        numbers
            .into_iter()
            .rev()
            .filter_map(|number| numbered(&self.traces, number))
            .take(MAX_NEW_EVIDENCE)
            .map(|trace| Evidence {
                source: trace.source,
                text: line(&trace.text, MAX_EVIDENCE_CHARS),
                observed_at: trace.at.min(self.now),
            })
            .collect()
    }

    /// Whether the profile already says this, or was told to forget it.
    fn is_said(&self, topic: Topic, text: &str) -> bool {
        let known = self.known.facts.facts.iter();
        let forgotten = self.known.facts.forgotten.iter();
        known.filter(|fact| fact.topic == topic).any(|fact| same(&fact.text, text))
            // A forgotten fact must not come back under another topic either.
            || forgotten.into_iter().any(|fact| same(&fact.text, text))
    }

    /// New facts, each with its place in the answer.
    fn new_facts(&self, answered: Vec<AnsweredFact>) -> Vec<(usize, NewFact)> {
        let mut facts: Vec<(usize, NewFact)> = Vec::new();
        for (index, fact) in answered.into_iter().enumerate() {
            let text = line(&secret_masking::mask(&fact.text).text, MAX_TEXT_CHARS - 1);
            let evidence = self.evidence(&fact.traces);
            let repeated = self.is_said(fact.topic, &text)
                || facts.iter().any(|(_, other)| same(&other.text, &text));
            if text.is_empty()
                || evidence.is_empty()
                || repeated
                || self.known.facts.closed_topics.contains(&fact.topic)
            {
                continue;
            }
            facts.push((
                index + 1,
                NewFact {
                    id: Uuid::now_v7(),
                    topic: fact.topic,
                    text,
                    confidence: fact
                        .confidence
                        .clamp(*GUESS_RANGE.start(), *GUESS_RANGE.end()),
                    evidence,
                },
            ));
            if facts.len() == MAX_NEW_FACTS {
                break;
            }
        }
        facts
    }

    fn updates(&self, support: Vec<Support>, against: Vec<Against>) -> Vec<FactUpdate> {
        let mut updates: HashMap<Uuid, FactUpdate> = HashMap::new();
        for doubt in against {
            let Some(fact) = numbered(&self.shown, doubt.fact) else {
                continue;
            };
            let evidence = self.evidence(&doubt.traces);
            // Only the person takes back what they agreed with.
            if evidence.is_empty() || fact.status == FactStatus::Confirmed {
                continue;
            }
            // A doubt does not make the fact fresh, so what it has faded by
            // must not be taken away twice.
            let mut known = self.known.facts.facts.iter();
            let stored = known.find(|known| known.id == fact.id).unwrap_or(fact);
            updates.entry(fact.id).or_insert(FactUpdate {
                fact_id: fact.id,
                text: None,
                confidence: stored
                    .confidence
                    .saturating_sub(DOUBT)
                    .max(*GUESS_RANGE.start()),
                change: Change::Weakened,
                evidence,
            });
        }
        for support in support {
            let Some(fact) = numbered(&self.shown, support.fact) else {
                continue;
            };
            let evidence = self.evidence(&support.traces);
            if evidence.is_empty() {
                continue;
            }
            let is_guess = fact.status == FactStatus::Guess;
            let text = support
                .text
                .map(|text| line(&secret_masking::mask(&text).text, MAX_TEXT_CHARS - 1))
                .filter(|text| is_guess && !text.is_empty() && *text != fact.text)
                .filter(|text| {
                    let mut forgotten = self.known.facts.forgotten.iter();
                    !forgotten.any(|fact| same(&fact.text, text))
                });
            let confidence = if is_guess {
                fact.confidence
                    .saturating_add(SUPPORT)
                    .min(*GUESS_RANGE.end())
            } else {
                fact.confidence
            };
            updates.entry(fact.id).or_insert(FactUpdate {
                fact_id: fact.id,
                change: if text.is_some() {
                    Change::Refined
                } else {
                    Change::Strengthened
                },
                text,
                confidence,
                evidence,
            });
        }

        updates.into_values().collect()
    }

    /// A verdict for every due prediction: one the model left out is unclear,
    /// and so is a hit or a miss that no trace shows.
    fn verdicts(&self, answered: &[AnsweredVerdict]) -> Vec<Verdict> {
        let judged = |index: usize| {
            let verdict = answered
                .iter()
                .find(|verdict| verdict.prediction == index + 1)?;
            let shown_by = self.evidence(&[verdict.trace?]).pop()?;
            matches!(verdict.outcome, Outcome::Hit | Outcome::Miss)
                .then_some((verdict.outcome, shown_by))
        };
        self.due
            .iter()
            .enumerate()
            .map(|(index, prediction)| {
                let (outcome, shown_by) = judged(index).unzip();
                Verdict {
                    prediction_id: prediction.id,
                    outcome: outcome.unwrap_or(Outcome::Unclear),
                    shown_by,
                }
            })
            .collect()
    }

    fn predictions(
        &self,
        answered: Vec<AnsweredPrediction>,
        facts: &[(usize, NewFact)],
    ) -> Vec<NewPrediction> {
        let open: Vec<&str> = self
            .still_open()
            .map(|prediction| prediction.text.as_str())
            .collect();
        let room = MAX_OPEN_PREDICTIONS
            .saturating_sub(open.len())
            .min(MAX_NEW_PREDICTIONS);
        let fact_of = |answer: &AnsweredPrediction| match (answer.fact, answer.new_fact) {
            (Some(number), _) => numbered(&self.shown, number).map(|fact| fact.id),
            (None, Some(number)) => facts
                .iter()
                .find(|(place, _)| *place == number)
                .map(|(_, fact)| fact.id),
            (None, None) => None,
        };
        answered
            .into_iter()
            .filter_map(|answer| {
                let text = line(&secret_masking::mask(&answer.text).text, MAX_TEXT_CHARS - 1);
                let repeated = open.iter().any(|other| same(other, &text));
                (!text.is_empty() && !repeated).then_some(NewPrediction {
                    id: Uuid::now_v7(),
                    fact_id: fact_of(&answer)?,
                    text,
                    due_at: self.now + Duration::days(answer.days.clamp(1, 7)),
                })
            })
            .take(room)
            .collect()
    }

    /// What the model's answer changes.
    pub(super) fn reading(&self, answer: serde_json::Value) -> Result<Reading, PersonProfileError> {
        // The error would quote the answer, which quotes the person.
        let answer: Answer = serde_json::from_value(answer)
            .map_err(|_| PersonProfileError::Invalid("the model's answer has another shape"))?;
        let facts = self.new_facts(answer.facts);
        let predictions = match self.rest_from {
            Some(_) => Vec::new(),
            None => self.predictions(answer.predictions, &facts),
        };

        Ok(Reading {
            updates: self.updates(answer.support, answer.against),
            verdicts: self.verdicts(&answer.verdicts),
            predictions,
            facts: facts.into_iter().map(|(_, fact)| fact).collect(),
        })
    }
}

/// Leave in `traces` the newest that fit into `room`, oldest first.
fn keep_newest(traces: &mut Vec<Trace>, room: usize) {
    traces.sort_by_key(|trace| std::cmp::Reverse(trace.at));
    let (count, _) = fitting(traces, room, trace_bytes);
    traces.truncate(count);
    traces.reverse();
}

/// Leave in `traces` the oldest that fit into `room`, and tell when the others
/// begin. They are in order already.
fn part(traces: &mut Vec<Trace>, room: usize) -> Option<DateTime<Utc>> {
    let (count, _) = fitting(traces, room, trace_bytes);
    let rest_from = traces.get(count)?.at;
    // Traces of one moment stay together, as the next read starts at a moment.
    let whole = traces.partition_point(|trace| trace.at < rest_from);
    if whole > 0 {
        traces.truncate(whole);
        return Some(rest_from);
    }
    // More of one moment than a read takes: the others are left out.
    let later = traces.iter().find(|trace| trace.at > rest_from);
    let later = later.map(|trace| trace.at);
    traces.truncate(count);
    later
}

/// Add a line; writing to a `String` cannot fail.
fn line_to(input: &mut String, line: std::fmt::Arguments<'_>) {
    let _ = writeln!(input, "{line}");
}
