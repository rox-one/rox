use person_profile_core::models::{FactStatus, Outcome, Start, Topic};
use rox_db_migrator::ROX_DB_MIGRATIONS;

use super::*;

const FROM_MAIL: Uuid = Uuid::from_u128(0x7000_8000_0000_0000_0001);
const FROM_BOTH: Uuid = Uuid::from_u128(0x7000_8000_0000_0000_0002);
const AGREED: Uuid = Uuid::from_u128(0x7000_8000_0000_0000_0003);
const OPEN: Uuid = Uuid::from_u128(0x7000_8000_0000_0000_0032);

/// The profile of `person_profile_learned.sql` is due long after this.
fn night() -> DateTime<Utc> {
    "2099-06-01T01:00:00Z".parse().expect("valid time")
}

fn first() -> RoxUserIdStr<'static> {
    RoxUserIdStr::parse_from_str("macro|first@test.com")
        .expect("valid user id")
        .into_owned()
}

fn evidence(source: Source, text: &str) -> Evidence {
    Evidence {
        source,
        text: text.to_string(),
        observed_at: night() - Duration::hours(1),
    }
}

fn new_fact(topic: Topic, text: &str, evidence: Vec<Evidence>) -> NewFact {
    NewFact {
        id: Uuid::now_v7(),
        topic,
        text: text.to_string(),
        confidence: 55,
        evidence,
    }
}

fn update(fact_id: Uuid, change: Change, text: Option<&str>) -> FactUpdate {
    FactUpdate {
        fact_id,
        text: text.map(ToString::to_string),
        confidence: 76,
        change,
        evidence: vec![evidence(Source::Tasks, "another task")],
    }
}

fn finished() -> Finished {
    Finished {
        read_at: night(),
        read_through: night(),
        sources: vec![Source::Tasks],
        next_read_at: night() + Duration::days(1),
    }
}

async fn claimed(readings: &PgProfileReadings) -> sqlx::Result<Claim> {
    let claim = readings.claim(night(), night() + Duration::minutes(10));
    Ok(claim.await?.expect("the profile is due"))
}

async fn texts(readings: &PgProfileReadings) -> sqlx::Result<Vec<String>> {
    let known = readings.known(&first(), DateTime::UNIX_EPOCH).await?;
    Ok(known
        .facts
        .facts
        .into_iter()
        .map(|fact| fact.text)
        .collect())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn a_due_profile_is_claimed_once_until_its_lease_ends(pool: PgPool) -> sqlx::Result<()> {
    let readings = PgProfileReadings::new(pool);
    let lease = night() + Duration::minutes(10);

    assert_eq!(readings.claim(Utc::now(), lease).await?, None);
    let claim = claimed(&readings).await?;
    assert_eq!(claim.user_id, first());
    assert_eq!((claim.language.as_str(), claim.failed_reads), ("ru", 0));
    let sources: Vec<_> = claim.sources.iter().map(|cursor| cursor.source).collect();
    assert_eq!(sources, vec![Source::Mail, Source::Tasks]);
    assert!(claim.sources[0].read_through.is_some());

    assert_eq!(readings.claim(night(), lease).await?, None);
    let later = lease + Duration::seconds(1);
    let second = readings.claim(later, later + Duration::minutes(10)).await?;
    assert!(second.is_some());

    // The first read has lost its claim and must change nothing.
    let stored = readings
        .store(&claim, &finished(), Reading::default())
        .await?;
    assert!(!stored);
    readings.postpone(&claim, night()).await?;
    assert_eq!(readings.claim(later, lease).await?, None);

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn a_read_adds_changes_judges_and_predicts(pool: PgPool) -> sqlx::Result<()> {
    let readings = PgProfileReadings::new(pool.clone());
    let profiles = PgPersonProfileRepo::new(pool.clone());
    sqlx::query("UPDATE person_profile_prediction SET made_at = '2099-05-31' WHERE id = $1")
        .bind(OPEN)
        .execute(&pool)
        .await?;
    let claim = claimed(&readings).await?;
    let learned = new_fact(
        Topic::GoalsWeek,
        "ships the page",
        vec![
            evidence(Source::Tasks, "a task"),
            evidence(Source::Mail, "a letter"),
        ],
    );
    let learned_id = learned.id;
    let repeated = new_fact(
        Topic::VoiceTone,
        "From Mail",
        vec![evidence(Source::Tasks, "a task")],
    );
    let prediction = |fact_id| NewPrediction {
        id: Uuid::now_v7(),
        fact_id,
        text: "will do it".to_string(),
        due_at: night() + Duration::days(2),
    };
    let reading = Reading {
        predictions: vec![prediction(learned_id), prediction(repeated.id)],
        facts: vec![learned, repeated],
        updates: vec![
            update(FROM_BOTH, Change::Refined, Some("leads design")),
            update(AGREED, Change::Strengthened, Some("must not change")),
            update(FROM_MAIL, Change::Weakened, None),
        ],
        verdicts: vec![Verdict {
            prediction_id: OPEN,
            outcome: Outcome::Hit,
            shown_by: Some(evidence(Source::Tasks, "it happened")),
        }],
    };

    assert!(readings.store(&claim, &finished(), reading).await?);

    let fact = profiles.fact(&first(), learned_id).await?.expect("stored");
    assert_eq!(fact.fact.status, FactStatus::Guess);
    assert_eq!(fact.fact.sources, vec![Source::Tasks, Source::Mail]);
    assert_eq!(fact.evidence.len(), 2);
    assert_eq!(fact.history[0].change, Change::Noticed);
    assert_eq!(fact.predictions.len(), 1);

    let refined = profiles.fact(&first(), FROM_BOTH).await?.expect("stored");
    assert_eq!(refined.fact.text, "leads design");
    assert_eq!(refined.fact.confidence, 76);
    assert_eq!(refined.fact.supported_at, night() - Duration::hours(1));
    assert_eq!(refined.evidence[0].text, "another task");
    let hit = refined.predictions.iter().find(|entry| entry.id == OPEN);
    let hit = hit.expect("judged");
    assert_eq!(hit.outcome, Outcome::Hit);
    assert_eq!(hit.outcome_text.as_deref(), Some("it happened"));

    let agreed = profiles.fact(&first(), AGREED).await?.expect("stored");
    assert_eq!(
        (agreed.fact.text.as_str(), agreed.fact.confidence),
        ("agreed", 100)
    );
    let weakened = profiles.fact(&first(), FROM_MAIL).await?.expect("stored");
    assert!(weakened.fact.supported_at < night() - Duration::days(1));

    // "From Mail" was known already.
    assert_eq!(texts(&readings).await?.len(), 4);
    let settings = profiles.settings(&first()).await?.expect("on");
    assert_eq!(settings.last_read_at, Some(night()));
    let tomorrow = night() + Duration::days(1);
    let early = tomorrow - Duration::minutes(1);
    assert_eq!(readings.claim(early, tomorrow).await?, None);
    let next = readings.claim(tomorrow, tomorrow + Duration::minutes(10));
    let next = next.await?.expect("due the next night");
    // Mail did not answer, so it is read from the same moment again.
    assert!(next.sources[0].read_through < Some(night()));
    assert_eq!(next.sources[1].read_through, Some(night()));

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn what_the_person_changes_during_a_read_wins(pool: PgPool) -> sqlx::Result<()> {
    let readings = PgProfileReadings::new(pool.clone());
    let profiles = PgPersonProfileRepo::new(pool.clone());
    let claim = claimed(&readings).await?;
    let start = Start {
        sources: vec![Source::Tasks, Source::Calendar],
        time_zone: "Europe/Moscow".to_string(),
        language: "ru".to_string(),
    };
    profiles.start(&first(), &start).await?;
    profiles
        .set_topic_closed(&first(), Topic::GoalsWeek, true)
        .await?;
    profiles.forget(&first(), FROM_BOTH).await?;
    // The fixture's read happens in 2099, so a rewrite "after" it is set here.
    profiles
        .confirm(&first(), AGREED, Some("rewritten"))
        .await?;
    sqlx::query("UPDATE person_profile_fact SET supported_at = '2099-06-02' WHERE id = $1")
        .bind(AGREED)
        .execute(&pool)
        .await?;

    let reading = Reading {
        facts: vec![
            new_fact(
                Topic::ToolsDaily,
                "from a letter",
                vec![evidence(Source::Mail, "a letter")],
            ),
            new_fact(
                Topic::GoalsWeek,
                "in a closed topic",
                vec![evidence(Source::Tasks, "a task")],
            ),
            new_fact(
                Topic::WorkRole,
                "FROM both",
                vec![evidence(Source::Tasks, "a task")],
            ),
        ],
        updates: vec![
            update(FROM_BOTH, Change::Strengthened, None),
            update(AGREED, Change::Strengthened, None),
        ],
        ..Reading::default()
    };
    assert!(readings.store(&claim, &finished(), reading).await?);

    // The guess from mail left with its source.
    assert_eq!(texts(&readings).await?, vec!["rewritten"]);
    let agreed = profiles.fact(&first(), AGREED).await?.expect("stored");
    assert_eq!(agreed.evidence, Vec::new());
    // The new calendar is read at once, not the next night.
    let claim = claimed(&readings).await?;
    assert_eq!(claim.sources.len(), 2);

    profiles.stop(&first()).await?;
    let stored = readings
        .store(&claim, &finished(), Reading::default())
        .await?;
    assert!(!stored);

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn a_failed_read_comes_back_and_old_entries_go(pool: PgPool) -> sqlx::Result<()> {
    let readings = PgProfileReadings::new(pool.clone());
    let profiles = PgPersonProfileRepo::new(pool);
    let claim = claimed(&readings).await?;
    readings
        .postpone(&claim, night() + Duration::minutes(30))
        .await?;
    let lease = night() + Duration::hours(2);
    assert_eq!(readings.claim(night(), lease).await?, None);

    let many: Vec<Evidence> = (0..20)
        .map(|index| evidence(Source::Tasks, &format!("task {index}")))
        .collect();
    let again = readings.claim(night() + Duration::hours(1), lease).await?;
    let again = again.expect("due again");
    assert_eq!(again.failed_reads, 1);
    let mut strengthened = update(FROM_BOTH, Change::Strengthened, None);
    strengthened.evidence = many;
    let reading = Reading {
        updates: vec![strengthened],
        ..Reading::default()
    };
    assert!(readings.store(&again, &finished(), reading).await?);

    let detail = profiles.fact(&first(), FROM_BOTH).await?.expect("stored");
    assert_eq!(detail.evidence.len(), 12);
    // Both predictions of the fixture are decades old by then.
    assert_eq!(detail.predictions, Vec::new());

    Ok(())
}
