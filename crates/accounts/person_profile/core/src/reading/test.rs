use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

use chrono::Timelike;
use rox_user_id::cowlike::CowLike;
use rox_user_id::user_id::RoxUserIdStr;
use serde_json::json;
use uuid::Uuid;

use super::models::{FactUpdate, NewFact, NewPrediction, SourceCursor, Verdict};
use super::ports::Known;
use super::*;
use crate::models::{Change, Evidence, Outcome, Topic};

type Failure = std::io::Error;

#[derive(Default)]
struct FakeReadings {
    due: Mutex<Vec<Claim>>,
    stored: Mutex<Vec<(Finished, Reading)>>,
    postponed: Mutex<Vec<DateTime<Utc>>>,
}

impl ProfileReadings for FakeReadings {
    type Err = Failure;

    async fn claim(&self, _: DateTime<Utc>, _: DateTime<Utc>) -> Result<Option<Claim>, Self::Err> {
        Ok(self.due.lock().unwrap().pop())
    }

    async fn known(&self, _: &RoxUserIdStr<'_>, _: DateTime<Utc>) -> Result<Known, Self::Err> {
        Ok(Known::default())
    }

    async fn store(
        &self,
        _: &Claim,
        finished: &Finished,
        reading: Reading,
    ) -> Result<bool, Self::Err> {
        let mut stored = self.stored.lock().unwrap();
        stored.push((finished.clone(), reading));
        Ok(true)
    }

    async fn postpone(&self, _: &Claim, next: DateTime<Utc>) -> Result<(), Self::Err> {
        self.postponed.lock().unwrap().push(next);
        Ok(())
    }
}

/// Tasks have one trace, documents have more than one read takes with the
/// newest last, the calendar is quiet and mail does not answer.
#[derive(Default)]
struct FakeTraces {
    since: Mutex<Vec<DateTime<Utc>>>,
}

impl Traces for FakeTraces {
    type Err = Failure;

    async fn traces(
        &self,
        _: &Claim,
        source: Source,
        since: DateTime<Utc>,
        until: DateTime<Utc>,
    ) -> Result<Vec<Trace>, Self::Err> {
        self.since.lock().unwrap().push(since);
        match source {
            Source::Tasks => Ok(vec![Trace {
                source,
                at: until,
                text: "a task".to_string(),
                detail: "created".to_string(),
            }]),
            Source::Documents => Ok((0..=MAX_SOURCE_TRACES)
                .rev()
                .map(|age| Trace {
                    source,
                    at: until - Duration::minutes(i64::try_from(age).unwrap()),
                    text: format!("document {age}{}", " of a long name".repeat(5)),
                    detail: "edited".to_string(),
                })
                .collect()),
            Source::Mail => Err(Failure::other("away")),
            _ => Ok(Vec::new()),
        }
    }
}

struct FakeReader {
    calls: AtomicUsize,
    answer: Option<serde_json::Value>,
}

impl ProfileReader for FakeReader {
    type Err = Failure;

    async fn read(
        &self,
        _: &RoxUserIdStr<'static>,
        _: String,
        _: String,
        _: serde_json::Value,
    ) -> Result<serde_json::Value, Self::Err> {
        self.calls.fetch_add(1, Ordering::Relaxed);
        self.answer
            .clone()
            .ok_or_else(|| Failure::other("overloaded"))
    }
}

fn claim(sources: &[Source], failed_reads: u8) -> Claim {
    Claim {
        user_id: RoxUserIdStr::parse_from_str("macro|first@test.com")
            .expect("valid user id")
            .into_owned(),
        lease_until: Utc::now(),
        due_at: Utc::now(),
        sources: sources
            .iter()
            .map(|source| SourceCursor {
                source: *source,
                read_through: None,
            })
            .collect(),
        time_zone: "Europe/Moscow".to_string(),
        language: "ru".to_string(),
        failed_reads,
    }
}

fn service(
    due: Vec<Claim>,
    answer: Option<serde_json::Value>,
) -> ProfileReadingService<FakeReadings, FakeTraces, FakeReader> {
    ProfileReadingService::new(
        FakeReadings {
            due: Mutex::new(due),
            ..FakeReadings::default()
        },
        FakeTraces::default(),
        FakeReader {
            calls: AtomicUsize::new(0),
            answer,
        },
    )
}

fn one_fact() -> serde_json::Value {
    json!({
        "facts": [{ "topic": "workRole", "text": "You design", "confidence": 60, "traces": [1] }],
        "support": [], "against": [], "verdicts": [], "predictions": []
    })
}

#[tokio::test]
async fn a_due_profile_learns_and_sleeps_until_the_next_night() {
    let sources = [Source::Tasks, Source::Mail];
    let service = service(vec![claim(&sources, 0)], Some(one_fact()));

    service.read_due(async || false).await.unwrap();

    let stored = service.readings.stored.lock().unwrap();
    let (finished, reading) = &stored[0];
    assert_eq!(reading.facts.len(), 1);
    // Mail did not answer: its cursor must not move.
    assert_eq!(finished.sources, vec![Source::Tasks]);
    let night = finished
        .next_read_at
        .with_timezone(&chrono_tz::Europe::Moscow);
    assert_eq!(night.hour(), READ_HOUR);
    assert!(finished.next_read_at > finished.read_through);
}

#[tokio::test]
async fn what_does_not_fit_is_read_soon_and_no_cursor_goes_back() {
    let mut claimed = claim(&[Source::Documents, Source::Tasks, Source::Mail], 0);
    let read = Utc::now();
    // Tasks were read while documents did not answer.
    claimed.sources[1].read_through = Some(read);
    let service = service(vec![claimed], Some(one_fact()));

    service.read_due(async || false).await.unwrap();

    let stored = service.readings.stored.lock().unwrap();
    let finished = &stored[0].0;
    assert_eq!(finished.sources, vec![Source::Documents]);
    assert!(finished.read_through < read);
    assert!(finished.read_at >= read);
    assert_eq!(finished.next_read_at, finished.read_at + NEXT_PART_AFTER);
}

#[tokio::test]
async fn a_quiet_day_costs_no_model_call() {
    let service = service(vec![claim(&[Source::Calendar], 0)], Some(one_fact()));

    service.read_due(async || false).await.unwrap();

    assert_eq!(service.reader.calls.load(Ordering::Relaxed), 0);
    let stored = service.readings.stored.lock().unwrap();
    assert_eq!(stored[0].1, Reading::default());
}

#[tokio::test]
async fn a_source_is_never_read_further_back_than_a_month() {
    let mut claimed = claim(&[Source::Calendar], 0);
    claimed.sources[0].read_through = Some(DateTime::UNIX_EPOCH);
    let service = service(vec![claimed], None);

    service.read_due(async || false).await.unwrap();

    let since = service.traces.since.lock().unwrap()[0];
    assert!(Utc::now() - since < FIRST_READ + Duration::minutes(1));
}

#[tokio::test]
async fn a_busy_source_gives_its_newest_traces() {
    let service = service(Vec::new(), None);

    let due = claim(&[Source::Documents], 0);
    let (traces, _) = service.collect(&due, Utc::now()).await;

    assert_eq!(traces.len(), MAX_SOURCE_TRACES);
    assert!(traces[0].text.starts_with("document 0 "));
}

#[tokio::test]
async fn a_failed_read_waits_longer_each_time_and_holds_up_nobody() {
    let sources = [Source::Tasks];
    let due = (0..5).map(|failed| claim(&sources, failed)).collect();
    let service = service(due, None);

    service.read_due(async || false).await.unwrap();

    assert!(service.readings.stored.lock().unwrap().is_empty());
    let postponed = service.readings.postponed.lock().unwrap();
    // The fake hands out the last one first: two have used up their retries.
    let minutes: Vec<i64> = postponed[2..]
        .iter()
        .map(|next| (*next - Utc::now()).num_minutes() + 1)
        .collect();
    assert_eq!(minutes, vec![480, 120, 30]);
    assert_eq!(postponed[0], postponed[1]);
}

#[tokio::test]
async fn a_paused_reader_claims_nobody() {
    let service = service(vec![claim(&[Source::Tasks], 0)], Some(one_fact()));

    service.read_due(async || true).await.unwrap();

    assert_eq!(service.readings.due.lock().unwrap().len(), 1);
}

#[test]
fn a_source_switched_off_meanwhile_leaves_no_trace_in_the_reading() {
    let evidence = |source| Evidence {
        source,
        text: "seen".to_string(),
        observed_at: Utc::now(),
    };
    let new_fact = |sources: &[Source]| NewFact {
        id: Uuid::now_v7(),
        topic: Topic::WorkRole,
        text: "a fact".to_string(),
        confidence: 50,
        evidence: sources.iter().copied().map(evidence).collect(),
    };
    let update = |sources: &[Source]| FactUpdate {
        fact_id: Uuid::now_v7(),
        text: Some("refined".to_string()),
        confidence: 50,
        change: Change::Refined,
        evidence: sources.iter().copied().map(evidence).collect(),
    };
    let verdict = |shown_by: Option<Source>| Verdict {
        prediction_id: Uuid::now_v7(),
        outcome: Outcome::Unclear,
        shown_by: shown_by.map(evidence),
    };
    let facts = vec![
        new_fact(&[Source::Mail]),
        new_fact(&[Source::Mail, Source::Tasks]),
        new_fact(&[Source::Tasks]),
        new_fact(&[Source::Tasks]),
    ];
    let prediction = |fact: &NewFact| NewPrediction {
        id: Uuid::now_v7(),
        fact_id: fact.id,
        text: "expected".to_string(),
        due_at: Utc::now(),
    };
    let reading = Reading {
        predictions: facts.iter().map(prediction).collect(),
        facts: facts.clone(),
        updates: vec![
            update(&[Source::Mail]),
            update(&[Source::Mail, Source::Tasks]),
        ],
        verdicts: vec![verdict(Some(Source::Mail)), verdict(None)],
    };

    let left = reading.only(&[Source::Tasks], 1);

    assert_eq!(left.facts, vec![facts[2].clone()]);
    let rests_on: Vec<Uuid> = left.predictions.iter().map(|entry| entry.fact_id).collect();
    assert_eq!(rests_on, vec![facts[2].id]);
    assert_eq!(left.updates.len(), 1);
    assert_eq!(
        (&left.updates[0].text, left.updates[0].evidence.len()),
        (&None, 1)
    );
    assert_eq!(left.verdicts.len(), 1);
}
