use serde_json::json;

use super::*;
use crate::models::{Facts, ForgottenFact, Source};

fn now() -> DateTime<Utc> {
    "2027-01-10T01:00:00Z".parse().unwrap()
}

fn trace(source: Source, hours_ago: i64, text: &str) -> Trace {
    Trace {
        source,
        at: now() - Duration::hours(hours_ago),
        text: text.to_string(),
        detail: "created".to_string(),
    }
}

fn fact(topic: Topic, status: FactStatus, confidence: u8, text: &str) -> Fact {
    Fact {
        id: Uuid::now_v7(),
        topic,
        area: topic.area(),
        text: text.to_string(),
        status,
        confidence,
        sources: vec![Source::Tasks],
        noticed_at: now(),
        supported_at: now(),
    }
}

fn prediction(fact: &Fact, due_in_hours: i64, text: &str) -> Prediction {
    Prediction {
        id: Uuid::now_v7(),
        fact_id: fact.id,
        topic: fact.topic,
        area: fact.area,
        sources: fact.sources.clone(),
        text: text.to_string(),
        made_at: now() - Duration::days(1),
        due_at: now() + Duration::hours(due_in_hours),
        outcome: Outcome::Open,
        outcome_text: None,
        checked_at: None,
        explanation: None,
    }
}

fn plan(known: Known, traces: Vec<Trace>) -> Plan {
    Plan::new(known, traces, chrono_tz::Europe::Moscow, now())
}

fn two_traces() -> Vec<Trace> {
    vec![
        trace(Source::Mail, 1, "the newer one"),
        trace(Source::Tasks, 5, "the older one"),
    ]
}

/// An answer with `changes` and nothing else.
fn answer(changes: serde_json::Value) -> serde_json::Value {
    let mut whole = json!({
        "facts": [], "support": [], "against": [], "verdicts": [], "predictions": []
    });
    for (key, value) in changes.as_object().unwrap() {
        whole[key] = value.clone();
    }
    whole
}

fn learned(known: Known, changes: serde_json::Value) -> Reading {
    plan(known, two_traces()).reading(answer(changes)).unwrap()
}

fn knowing(facts: Vec<Fact>) -> Known {
    Known {
        facts: Facts {
            facts,
            ..Facts::default()
        },
        ..Known::default()
    }
}

#[test]
fn a_fact_takes_its_sources_from_the_traces_it_names() {
    let reading = learned(
        Known::default(),
        json!({ "facts": [
            { "topic": "workRole", "text": " You lead\n design ", "confidence": 100, "traces": [1, 2, 2, 7, 0] },
            { "topic": "workCompany", "text": "You sell bicycles", "confidence": 50, "traces": [9] },
            { "topic": "voiceTone", "text": " ", "confidence": 50, "traces": [1] }
        ]}),
    );

    assert_eq!(reading.facts.len(), 1);
    let fact = &reading.facts[0];
    assert_eq!(
        (fact.text.as_str(), fact.confidence),
        ("You lead design", 95)
    );
    let evidence: Vec<_> = fact
        .evidence
        .iter()
        .map(|entry| (entry.source, entry.text.as_str()))
        .collect();
    assert_eq!(
        evidence,
        vec![
            (Source::Mail, "the newer one"),
            (Source::Tasks, "the older one")
        ]
    );
}

#[test]
fn what_is_known_forgotten_or_closed_is_not_learned_again() {
    let known = Known {
        facts: Facts {
            facts: vec![fact(
                Topic::WorkRole,
                FactStatus::Guess,
                50,
                "You lead the design team",
            )],
            forgotten: vec![ForgottenFact {
                id: Uuid::now_v7(),
                topic: Topic::RhythmRest,
                text: "You never work on Fridays".to_string(),
            }],
            closed_topics: vec![Topic::GoalsYear],
        },
        ..Known::default()
    };

    let reading = learned(
        known,
        json!({ "facts": [
            { "topic": "workRole", "text": "You lead the design team.", "confidence": 50, "traces": [1] },
            { "topic": "rhythmFocus", "text": "You never work on fridays!", "confidence": 50, "traces": [1] },
            { "topic": "goalsYear", "text": "You want to ship", "confidence": 50, "traces": [1] },
            { "topic": "toolsDaily", "text": "You write in Markdown", "confidence": 50, "traces": [1] },
            { "topic": "toolsDaily", "text": "You write in markdown", "confidence": 50, "traces": [2] }
        ]}),
    );

    let texts: Vec<&str> = reading
        .facts
        .iter()
        .map(|fact| fact.text.as_str())
        .collect();
    assert_eq!(texts, vec!["You write in Markdown"]);
}

#[test]
fn guesses_move_and_what_the_person_agreed_with_stays() {
    let guess = fact(Topic::VoiceTone, FactStatus::Guess, 50, "You write briefly");
    let doubted = fact(Topic::VoiceWords, FactStatus::Guess, 20, "You avoid jargon");
    let agreed = fact(Topic::RulesNever, FactStatus::Confirmed, 100, "Never call");
    let ids = [agreed.id, guess.id, doubted.id];
    let known = knowing(vec![guess, doubted, agreed]);
    // The model sees them by topic: the voice first, then the rules.
    let order = plan(known.clone(), Vec::new()).shown;
    let number = |id: Uuid| order.iter().position(|fact| fact.id == id).unwrap() + 1;

    let reading = learned(
        known,
        json!({
            "support": [
                { "fact": number(ids[1]), "traces": [1], "text": "You write in two lines" },
                { "fact": number(ids[0]), "traces": [1], "text": "Call at any time" },
                { "fact": number(ids[2]), "traces": [1] },
                { "fact": 40, "traces": [1] }
            ],
            "against": [
                { "fact": number(ids[2]), "traces": [2] },
                { "fact": number(ids[0]), "traces": [2] }
            ]
        }),
    );

    let update = |id: Uuid| {
        let update = reading.updates.iter().find(|update| update.fact_id == id);
        let update = update.unwrap();
        (update.change, update.confidence, update.text.as_deref())
    };
    assert_eq!(reading.updates.len(), 3);
    assert_eq!(update(ids[0]), (Change::Strengthened, 100, None));
    assert_eq!(
        update(ids[1]),
        (Change::Refined, 56, Some("You write in two lines"))
    );
    assert_eq!(update(ids[2]), (Change::Weakened, 10, None));
}

#[test]
fn a_prediction_counts_only_when_a_trace_shows_it() {
    let base = fact(Topic::RhythmFocus, FactStatus::Guess, 70, "You start early");
    let due: Vec<Prediction> = (0..4)
        .map(|index| prediction(&base, -1, &format!("due {index}")))
        .collect();
    let ids: Vec<Uuid> = due.iter().map(|entry| entry.id).collect();
    let known = Known {
        predictions: due,
        ..knowing(vec![base])
    };

    let verdicts = learned(
        known,
        json!({ "verdicts": [
            { "prediction": 1, "outcome": "hit", "trace": 2 },
            { "prediction": 2, "outcome": "miss" },
            { "prediction": 3, "outcome": "hit", "trace": 99 }
        ]}),
    )
    .verdicts;

    let outcomes: Vec<_> = verdicts.iter().map(|verdict| verdict.outcome).collect();
    assert_eq!(
        outcomes,
        vec![
            Outcome::Hit,
            Outcome::Unclear,
            Outcome::Unclear,
            Outcome::Unclear
        ]
    );
    assert_eq!(verdicts[0].prediction_id, ids[0]);
    let shown_by = verdicts[0].shown_by.as_ref().unwrap();
    assert_eq!(shown_by.text, "the newer one");
}

#[test]
fn predictions_rest_on_a_fact_and_do_not_repeat() {
    let base = fact(Topic::RhythmFocus, FactStatus::Guess, 70, "You start early");
    let base_id = base.id;
    let known = Known {
        predictions: vec![prediction(&base, 20, "You will plan on Monday")],
        ..knowing(vec![base])
    };

    let reading = learned(
        known,
        json!({
            "facts": [
                { "topic": "workRole", "text": "dropped", "confidence": 50, "traces": [] },
                { "topic": "workRole", "text": "You lead design", "confidence": 50, "traces": [1] }
            ],
            "predictions": [
                { "fact": 1, "text": "You will plan on monday", "days": 1 },
                { "newFact": 1, "text": "rests on a dropped fact", "days": 1 },
                { "text": "rests on nothing", "days": 1 },
                { "fact": 1, "text": "You will answer mail at nine", "days": 90 },
                { "newFact": 2, "text": "You will review a draft", "days": 2 }
            ]
        }),
    );

    let rests_on: Vec<_> = reading
        .predictions
        .iter()
        .map(|entry| entry.fact_id)
        .collect();
    assert_eq!(rests_on, vec![base_id, reading.facts[0].id]);
    assert_eq!(reading.predictions[0].due_at, now() + Duration::days(7));
}

#[test]
fn only_so_many_predictions_wait_at_once() {
    let base = fact(Topic::RhythmFocus, FactStatus::Guess, 70, "You start early");
    let known = Known {
        predictions: (0..MAX_OPEN_PREDICTIONS)
            .map(|index| prediction(&base, 20, &format!("number{index}")))
            .collect(),
        ..knowing(vec![base])
    };

    let reading = learned(
        known,
        json!({ "predictions": [{ "fact": 1, "text": "one more", "days": 1 }] }),
    );

    assert_eq!(reading.predictions, Vec::new());
}

#[test]
fn the_model_sees_local_time_and_no_secrets() {
    let key = format!("ghp_{}", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8");
    let traces = vec![
        trace(Source::Chats, 1, &format!("use {key} for it")),
        trace(Source::Chats, 2, &"long ".repeat(500)),
        trace(Source::Chats, 3, "  "),
    ];
    let known = Known {
        facts: Facts {
            closed_topics: vec![Topic::GoalsYear],
            ..Facts::default()
        },
        ..Known::default()
    };

    let plan = plan(known, traces);
    let input = plan.input();

    assert_eq!(plan.traces(), 2);
    assert!(input.contains("Sun 2027-01-10 04:00"));
    assert!(input.contains("2. [chats, Sun 2027-01-10 03:00; created] use "));
    assert!(!input.contains(&key));
    assert!(!input.contains("goalsYear"));
    assert!(input.contains("goalsWeek"));
    assert!(input.len() < 6_000);
}

#[test]
fn the_newest_traces_are_kept_when_there_are_too_many() {
    let many = (0..400)
        .map(|hours| trace(Source::Tasks, hours, &format!("number {hours}")))
        .collect();
    let plan = plan(Known::default(), many);

    assert_eq!(plan.traces(), MAX_TRACES);
    assert_eq!(plan.traces.last().unwrap().text, "number 0");

    let long = (0..400)
        .map(|hours| trace(Source::Tasks, hours, &"слово ".repeat(60)))
        .collect();
    let plan = super::Plan::new(Known::default(), long, chrono_tz::UTC, now());
    let length: usize = plan.traces.iter().map(|trace| trace.text.len()).sum();
    assert!(length <= MAX_TRACE_CHARS && plan.traces() > 50);
}

#[test]
fn an_answer_of_another_shape_is_refused_without_quoting_it() {
    let error = plan(Known::default(), two_traces())
        .reading(json!({ "facts": "You live at a secret place" }))
        .unwrap_err();

    assert!(!error.to_string().contains("secret"));
}

#[test]
fn an_example_answer_matches_the_schema() {
    let topics = &schema()["properties"]["facts"]["items"]["properties"]["topic"]["enum"];

    assert_eq!(topics.as_array().unwrap().len(), Topic::iter().count());
    assert!(system_prompt("ru").ends_with("Language of the profile: ru\n"));
}
