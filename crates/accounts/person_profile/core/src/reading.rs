//! How a profile fills itself: once a day the app reads what the person did
//! since the last read, asks a model what follows from it, and checks what it
//! had expected.

pub mod models;
mod plan;
pub mod ports;
#[cfg(test)]
mod test;

use chrono::{DateTime, Days, Duration, NaiveTime, TimeZone, Utc};
use tracing::Instrument;

use crate::models::{ACCURACY_WINDOW, PersonProfileError, Source};
use models::{Claim, Finished, Reading, Trace};
use plan::Plan;
use ports::{ProfileReader, ProfileReadings, Traces};

/// How far back a source is read the first time, and at most.
const FIRST_READ: Duration = Duration::days(30);
/// How long one person's read may take. Shorter than [`LEASE`].
const READ_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(240);
/// How long a claimed read keeps others away.
const LEASE: Duration = Duration::minutes(10);
/// When a failed read is tried again, by how often it has failed.
const RETRY_AFTER: [Duration; 3] = [
    Duration::minutes(30),
    Duration::hours(2),
    Duration::hours(8),
];
/// The hour, where the person is, at which the day before is read.
const READ_HOUR: u32 = 4;
/// The most profiles one round reads.
const ROUND: usize = 25;
/// The most traces of one source in one read, the newest ones.
const MAX_SOURCE_TRACES: usize = 120;
/// How soon the next part follows when the traces do not fit into one read.
/// Others who are due go first.
const NEXT_PART_AFTER: Duration = Duration::minutes(5);

/// What became of one claimed read.
#[derive(Debug, Clone, Copy, PartialEq, Eq, strum::AsRefStr)]
#[strum(serialize_all = "snake_case")]
enum ReadOutcome {
    /// The model read new traces or judged predictions.
    Learned,
    /// Nothing happened since the last read.
    Quiet,
    /// The profile was stopped or read again meanwhile.
    Dropped,
}

/// Fills the profiles that are due.
#[derive(Debug, Clone)]
pub struct ProfileReadingService<R, T, M> {
    readings: R,
    traces: T,
    reader: M,
}

fn internal(error: impl std::error::Error + Send + Sync + 'static) -> PersonProfileError {
    PersonProfileError::Internal(rootcause::Report::new(error).into_dynamic())
}

/// The next night where the person is. An unknown zone counts as UTC.
fn next_night(time_zone: chrono_tz::Tz, now: DateTime<Utc>) -> DateTime<Utc> {
    let tomorrow = now.with_timezone(&time_zone).date_naive() + Days::new(1);
    NaiveTime::from_hms_opt(READ_HOUR, 0, 0)
        .and_then(|time| {
            time_zone
                .from_local_datetime(&tomorrow.and_time(time))
                .earliest()
        })
        .map_or(now + Duration::days(1), |night| night.with_timezone(&Utc))
}

/// Those of `sources` that were not read up to `moment` before: none goes back.
fn behind(claim: &Claim, sources: &[Source], moment: DateTime<Utc>) -> Vec<Source> {
    let mut cursors = claim.sources.iter().filter(|cursor| {
        sources.contains(&cursor.source) && cursor.read_through.is_none_or(|read| read < moment)
    });
    cursors.by_ref().map(|cursor| cursor.source).collect()
}

impl<R: ProfileReadings, T: Traces, M: ProfileReader> ProfileReadingService<R, T, M> {
    /// Create the service from its storage, the person's traces and the model.
    pub fn new(readings: R, traces: T, reader: M) -> Self {
        Self {
            readings,
            traces,
            reader,
        }
    }

    /// Read the profiles that are due, one after another, until none is left,
    /// the round is full or `paused` says to stop.
    #[tracing::instrument(err, skip_all, fields(read = tracing::field::Empty))]
    pub async fn read_due<P, F>(&self, mut paused: P) -> Result<(), PersonProfileError>
    where
        P: FnMut() -> F + Send,
        F: Future<Output = bool> + Send,
    {
        let mut read = 0;
        while read < ROUND && !paused().await {
            let now = Utc::now();
            let claim = self.readings.claim(now, now + LEASE).await;
            let Some(claim) = claim.map_err(internal)? else {
                break;
            };
            read += 1;
            let span = tracing::info_span!(
                "person_profile.read",
                sources = claim.sources.len(),
                failed_reads = claim.failed_reads,
                traces = tracing::field::Empty,
                partial = tracing::field::Empty,
                facts = tracing::field::Empty,
                verdicts = tracing::field::Empty,
                outcome = tracing::field::Empty,
            );
            self.attempt(&claim, now).instrument(span).await?;
        }
        tracing::Span::current().record("read", read);

        Ok(())
    }

    async fn attempt(&self, claim: &Claim, now: DateTime<Utc>) -> Result<(), PersonProfileError> {
        let time_zone = claim.time_zone.parse().unwrap_or(chrono_tz::UTC);
        let read = tokio::time::timeout(READ_TIMEOUT, self.read(claim, time_zone, now)).await;
        let error = match read {
            Ok(Ok(outcome)) => {
                tracing::Span::current().record("outcome", outcome.as_ref());
                return Ok(());
            }
            Ok(Err(error)) => Some(error),
            Err(_) => None,
        };
        // The model's own words can quote the person, so only the kind is said.
        tracing::Span::current().record("outcome", "failed");
        tracing::warn!(
            timed_out = error.is_none(),
            kind = error.as_ref().map(PersonProfileError::kind),
            "profile read failed"
        );
        let next = RETRY_AFTER
            .get(usize::from(claim.failed_reads))
            .map_or_else(|| next_night(time_zone, now), |delay| now + *delay);

        self.readings.postpone(claim, next).await.map_err(internal)
    }

    async fn read(
        &self,
        claim: &Claim,
        time_zone: chrono_tz::Tz,
        now: DateTime<Utc>,
    ) -> Result<ReadOutcome, PersonProfileError> {
        let (traces, read_sources) = self.collect(claim, now).await;
        let known = self.readings.known(&claim.user_id, now - ACCURACY_WINDOW);
        let known = known.await.map_err(internal)?;
        let plan = Plan::new(known, traces, time_zone, now, claim.failed_reads.into());
        let span = tracing::Span::current();
        span.record("traces", plan.traces());
        span.record("partial", plan.rest_from().is_some());

        let (reading, outcome) = if plan.is_empty() {
            (Reading::default(), ReadOutcome::Quiet)
        } else {
            let answer = self
                .reader
                .read(
                    &claim.user_id,
                    plan::system_prompt(&claim.language),
                    plan.input(),
                    plan::schema(),
                )
                .await
                .map_err(internal)?;
            (plan.reading(answer)?, ReadOutcome::Learned)
        };
        span.record("facts", reading.facts.len());
        span.record("verdicts", reading.verdicts.len());
        let finished = match plan.rest_from() {
            None => Finished {
                read_at: now,
                read_through: now,
                sources: read_sources,
                next_read_at: next_night(time_zone, now),
            },
            Some(rest_from) => Finished {
                read_at: now,
                read_through: rest_from,
                sources: behind(claim, &read_sources, rest_from),
                next_read_at: now + NEXT_PART_AFTER,
            },
        };
        let stored = self.readings.store(claim, &finished, reading);

        Ok(if stored.await.map_err(internal)? {
            outcome
        } else {
            ReadOutcome::Dropped
        })
    }

    /// The traces since each source was last read, and the sources that
    /// answered. One that did not is read from the same moment next time.
    async fn collect(&self, claim: &Claim, now: DateTime<Utc>) -> (Vec<Trace>, Vec<Source>) {
        let mut traces = Vec::new();
        let mut answered = Vec::with_capacity(claim.sources.len());
        for cursor in &claim.sources {
            let earliest = now - FIRST_READ;
            let since = cursor
                .read_through
                .map_or(earliest, |read| read.max(earliest));
            let found = self.traces.traces(claim, cursor.source, since, now).await;
            match found {
                Ok(mut found) => {
                    answered.push(cursor.source);
                    // A source may answer in parts, each in its own order.
                    found.sort_by_key(|trace| std::cmp::Reverse(trace.at));
                    found.truncate(MAX_SOURCE_TRACES);
                    traces.append(&mut found);
                }
                Err(error) => {
                    tracing::warn!(error = ?error, source = %cursor.source, "a profile source did not answer");
                }
            }
        }

        (traces, answered)
    }
}
