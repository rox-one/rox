use uuid::Uuid;

use super::*;

fn now() -> DateTime<Utc> {
    "2027-01-31T12:00:00Z".parse().unwrap()
}

fn settings(sources: &[Source]) -> Settings {
    Settings {
        sources: sources.to_vec(),
        started_at: now() - Duration::days(15),
        last_read_at: None,
    }
}

fn fact(topic: Topic, confidence: u8, sources: &[Source], noticed_days_ago: i64) -> Fact {
    Fact {
        id: Uuid::now_v7(),
        topic,
        area: topic.area(),
        text: "known".to_string(),
        status: FactStatus::Guess,
        confidence,
        sources: sources.to_vec(),
        noticed_at: now() - Duration::days(noticed_days_ago),
        supported_at: now(),
    }
}

fn prediction(fact: &Fact, outcome: Outcome) -> Prediction {
    Prediction {
        id: Uuid::now_v7(),
        fact_id: fact.id,
        topic: fact.topic,
        area: fact.area,
        sources: fact.sources.clone(),
        text: "expected".to_string(),
        made_at: now(),
        due_at: now(),
        outcome,
        outcome_text: None,
        checked_at: None,
        explanation: None,
    }
}

fn judged(hits: u32, checked: u32) -> Accuracy {
    Accuracy { hits, checked }
}

#[test]
fn every_area_and_source_is_shown_even_when_empty() {
    let shown = overview(settings(&[]), &Facts::default(), Vec::new(), now());

    assert_eq!(shown.areas.len(), 12);
    assert_eq!(shown.sources.len(), 8);
    assert_eq!(shown.understanding.level, Level::Acquaintance);
    assert_eq!(shown.understanding.facts_to_next, 20);
    let gaps: usize = shown.areas.iter().map(|area| area.gaps.len()).sum();
    assert_eq!(gaps, Topic::iter().count());
}

#[test]
fn progress_is_counted_by_area_and_by_source() {
    let role = fact(Topic::WorkRole, 90, &[Source::Tasks, Source::Mail], 1);
    let company = Fact {
        status: FactStatus::Confirmed,
        ..fact(Topic::WorkCompany, 51, &[Source::Person], 1)
    };
    let recent = vec![
        prediction(&role, Outcome::Hit),
        prediction(&role, Outcome::Miss),
        prediction(&role, Outcome::Open),
        prediction(&company, Outcome::Unclear),
    ];
    let facts = Facts {
        facts: vec![role, company],
        ..Facts::default()
    };

    let shown = overview(settings(&[Source::Tasks]), &facts, recent, now());

    let work = &shown.areas[0];
    assert_eq!((work.area, work.facts, work.confirmed), (Area::Work, 2, 1));
    assert_eq!(work.confidence, 70);
    assert_eq!(work.accuracy, judged(1, 2));
    assert_eq!(shown.accuracy, judged(1, 2));
    let by_source = |source| {
        let entry = shown.sources.iter().find(|entry| entry.source == source);
        entry.map(|entry| (entry.enabled, entry.areas.len(), entry.accuracy))
    };
    assert_eq!(by_source(Source::Tasks), Some((true, 1, judged(1, 2))));
    assert_eq!(by_source(Source::Mail), Some((false, 1, judged(1, 2))));
    assert_eq!(by_source(Source::Person), Some((true, 1, judged(0, 0))));
    assert_eq!(by_source(Source::Calendar), Some((false, 0, judged(0, 0))));
}

#[test]
fn growth_starts_with_the_profile() {
    let facts = Facts {
        facts: vec![
            fact(Topic::WorkRole, 50, &[], 14),
            fact(Topic::VoiceTone, 50, &[], 3),
        ],
        ..Facts::default()
    };

    let weeks: Vec<u32> = growth(&settings(&[]), &facts, now())
        .iter()
        .map(|week| week.facts)
        .collect();

    assert_eq!(weeks, vec![1, 1, 2]);
}

#[test]
fn a_level_needs_both_facts_and_true_predictions() {
    for (facts, accuracy, level) in [
        (19, judged(60, 60), Level::Acquaintance),
        (20, judged(0, 0), Level::Habits),
        (500, judged(9, 9), Level::Habits),
        (50, judged(10, 20), Level::Connections),
        (500, judged(10, 21), Level::Habits),
        (100, judged(30, 42), Level::Foresight),
        (150, judged(85, 100), Level::Trust),
    ] {
        assert_eq!(understanding(facts, accuracy).level, level);
    }
}

#[test]
fn reaching_what_is_missing_reaches_the_next_level() {
    for facts in [0, 20, 49, 50, 99, 100, 150] {
        for (hits, checked) in [(0, 0), (3, 30), (10, 20), (29, 100), (59, 60), (70, 100)] {
            let before = understanding(facts, judged(hits, checked));
            let more = before.hits_to_next;
            let after = understanding(
                facts + before.facts_to_next,
                judged(hits + more, checked + more),
            );

            assert!(after.level > before.level || before.level == Level::Trust);
        }
    }
}
