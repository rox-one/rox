//! What the facts and predictions of a profile add up to.

#[cfg(test)]
mod test;

use std::collections::BTreeSet;

use chrono::{DateTime, Duration, Utc};
use strum::IntoEnumIterator;

use crate::models::{
    Accuracy, Area, AreaCount, AreaProgress, Fact, FactStatus, Facts, Level, Outcome, Overview,
    Prediction, Settings, Source, SourceProgress, Topic, Understanding, WeekCount,
};

/// How many weeks of growth an overview shows.
const GROWTH_WEEKS: i32 = 26;
/// How many predictions an overview shows.
const SHOWN_PREDICTIONS: usize = 24;

/// What a level takes: facts known, predictions that came true in the last 30
/// days, and the share of them, in percent.
fn needed(level: Level) -> (u32, u32, u32) {
    match level {
        Level::Acquaintance => (0, 0, 0),
        Level::Habits => (20, 0, 0),
        Level::Connections => (50, 10, 50),
        Level::Foresight => (100, 30, 70),
        Level::Trust => (150, 60, 85),
    }
}

fn count(length: usize) -> u32 {
    u32::try_from(length).unwrap_or(u32::MAX)
}

fn accuracy<'a>(predictions: impl Iterator<Item = &'a Prediction>) -> Accuracy {
    predictions.fold(Accuracy::default(), |sum, prediction| {
        match prediction.outcome {
            Outcome::Hit => Accuracy {
                hits: sum.hits + 1,
                checked: sum.checked + 1,
            },
            Outcome::Miss => Accuracy {
                checked: sum.checked + 1,
                ..sum
            },
            Outcome::Open | Outcome::Unclear => sum,
        }
    })
}

/// True predictions missing for `hits` of them that also make `share` percent
/// of all judged ones.
fn hits_missing(accuracy: Accuracy, hits: u32, share: u32) -> u32 {
    let for_count = hits.saturating_sub(accuracy.hits);
    // Each further hit adds to both sides: (h + x) / (c + x) >= share / 100.
    let short = (share * accuracy.checked).saturating_sub(100 * accuracy.hits);
    let for_share = short.div_ceil(100u32.saturating_sub(share).max(1));
    for_count.max(for_share)
}

fn understanding(facts: u32, accuracy: Accuracy) -> Understanding {
    let missing = |level| {
        let (needed_facts, hits, share) = needed(level);
        (
            needed_facts.saturating_sub(facts),
            hits_missing(accuracy, hits, share),
        )
    };
    let level = Level::iter()
        .take_while(|level| missing(*level) == (0, 0))
        .last()
        .unwrap_or(Level::Acquaintance);
    let (facts_to_next, hits_to_next) = Level::iter()
        .find(|next| *next > level)
        .map_or((0, 0), missing);

    Understanding {
        level,
        facts_to_next,
        hits_to_next,
    }
}

/// Topics nothing is known about and the person has not closed, in the order
/// worth asking.
pub(crate) fn gaps(facts: &Facts) -> Vec<Topic> {
    let known: BTreeSet<Topic> = facts
        .facts
        .iter()
        .map(|fact| fact.topic)
        .chain(facts.closed_topics.iter().copied())
        .collect();
    let mut open: Vec<Topic> = Topic::iter()
        .filter(|topic| !known.contains(topic))
        .collect();
    // An area nothing is known about comes before one that only misses a part.
    open.sort_by_key(|topic| {
        facts
            .facts
            .iter()
            .filter(|fact| fact.area == topic.area())
            .count()
    });
    open
}

fn area_progress(area: Area, facts: &Facts, gaps: &[Topic], recent: &[Prediction]) -> AreaProgress {
    let own: Vec<&Fact> = facts
        .facts
        .iter()
        .filter(|fact| fact.area == area)
        .collect();
    let sum: u32 = own.iter().map(|fact| u32::from(fact.confidence)).sum();

    AreaProgress {
        area,
        facts: count(own.len()),
        confirmed: count(
            own.iter()
                .filter(|fact| fact.status == FactStatus::Confirmed)
                .count(),
        ),
        confidence: u8::try_from(sum / count(own.len()).max(1)).unwrap_or(u8::MAX),
        gaps: gaps
            .iter()
            .copied()
            .filter(|topic| topic.area() == area)
            .collect(),
        accuracy: accuracy(recent.iter().filter(|prediction| prediction.area == area)),
    }
}

fn source_progress(
    source: Source,
    settings: &Settings,
    facts: &Facts,
    recent: &[Prediction],
) -> SourceProgress {
    let supported = |area: Area| {
        facts
            .facts
            .iter()
            .filter(|fact| fact.area == area && fact.sources.contains(&source))
            .count()
    };

    SourceProgress {
        source,
        enabled: source == Source::Person || settings.sources.contains(&source),
        areas: Area::iter()
            .map(|area| AreaCount {
                area,
                facts: count(supported(area)),
            })
            .filter(|share| share.facts > 0)
            .collect(),
        accuracy: accuracy(
            recent
                .iter()
                .filter(|prediction| prediction.sources.contains(&source)),
        ),
    }
}

fn growth(settings: &Settings, facts: &Facts, now: DateTime<Utc>) -> Vec<WeekCount> {
    (0..GROWTH_WEEKS)
        .rev()
        .map(|weeks| now - Duration::weeks(i64::from(weeks)))
        .filter(|until| *until >= settings.started_at)
        .map(|until| WeekCount {
            until,
            facts: count(
                facts
                    .facts
                    .iter()
                    .filter(|fact| fact.noticed_at <= until)
                    .count(),
            ),
        })
        .collect()
}

/// The overview of a profile. `recent` is the predictions of the last 30 days,
/// newest first.
pub(crate) fn overview(
    settings: Settings,
    facts: &Facts,
    recent: Vec<Prediction>,
    now: DateTime<Utc>,
) -> Overview {
    let total = accuracy(recent.iter());
    let known = count(facts.facts.len());
    let gaps = gaps(facts);

    Overview {
        facts: known,
        accuracy: total,
        understanding: understanding(known, total),
        areas: Area::iter()
            .map(|area| area_progress(area, facts, &gaps, &recent))
            .collect(),
        sources: Source::iter()
            .map(|source| source_progress(source, &settings, facts, &recent))
            .collect(),
        growth: growth(&settings, facts, now),
        predictions: recent.into_iter().take(SHOWN_PREDICTIONS).collect(),
        settings,
    }
}
