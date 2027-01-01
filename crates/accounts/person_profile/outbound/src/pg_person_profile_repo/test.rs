use person_profile_core::models::{FactStatus, Outcome, Source};
use rox_db_migrator::ROX_DB_MIGRATIONS;
use rox_user_id::cowlike::CowLike;

use super::*;

const FROM_MAIL: Uuid = Uuid::from_u128(0x7000_8000_0000_0000_0001);
const FROM_BOTH: Uuid = Uuid::from_u128(0x7000_8000_0000_0000_0002);
const AGREED: Uuid = Uuid::from_u128(0x7000_8000_0000_0000_0003);
const MISSED: Uuid = Uuid::from_u128(0x7000_8000_0000_0000_0031);

fn user(id: &'static str) -> RoxUserIdStr<'static> {
    RoxUserIdStr::parse_from_str(id)
        .expect("valid user id")
        .into_owned()
}

fn first() -> RoxUserIdStr<'static> {
    user("macro|first@test.com")
}

fn second() -> RoxUserIdStr<'static> {
    user("macro|second@test.com")
}

fn start(sources: &[Source]) -> Start {
    Start {
        sources: sources.to_vec(),
        time_zone: "Europe/Moscow".to_string(),
        language: "ru".to_string(),
    }
}

async fn stored_confidence(repo: &PgPersonProfileRepo) -> sqlx::Result<Option<u8>> {
    let detail = repo.fact(&first(), FROM_BOTH).await?;
    Ok(detail.map(|detail| detail.fact.confidence))
}

fn told(key: &str) -> Told {
    Told {
        id: Uuid::now_v7(),
        topic: Topic::SkillsStrong,
        text: "plans products".to_string(),
        key: key.to_string(),
    }
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "../../fixtures", scripts("person_profile_people"))
)]
async fn a_profile_starts_changes_and_stops(pool: PgPool) -> sqlx::Result<()> {
    let repo = PgPersonProfileRepo::new(pool);
    assert_eq!(repo.settings(&first()).await?, None);

    repo.start(&first(), &start(&[Source::Tasks])).await?;
    repo.start(&first(), &start(&[Source::Calendar, Source::Tasks]))
        .await?;
    repo.tell(&first(), &told("answer")).await?;

    let settings = repo.settings(&first()).await?.expect("switched on");
    assert_eq!(settings.sources, vec![Source::Tasks, Source::Calendar]);
    assert_eq!(repo.settings(&second()).await?, None);

    repo.stop(&first()).await?;
    assert_eq!(repo.settings(&first()).await?, None);
    assert_eq!(repo.facts(&first()).await?, Facts::default());

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn a_source_that_is_switched_off_leaves_nothing_behind(pool: PgPool) -> sqlx::Result<()> {
    let repo = PgPersonProfileRepo::new(pool);

    repo.start(&first(), &start(&[Source::Tasks])).await?;

    let facts = repo.facts(&first()).await?.facts;
    let left: Vec<_> = facts
        .iter()
        .map(|fact| (fact.id, fact.sources.clone()))
        .collect();
    assert_eq!(
        left,
        vec![
            (AGREED, vec![Source::Person]),
            (FROM_BOTH, vec![Source::Tasks]),
        ]
    );
    let detail = repo.fact(&first(), FROM_BOTH).await?.expect("still known");
    assert_eq!(detail.evidence.len(), 1);
    assert_eq!(detail.evidence[0].source, Source::Tasks);
    let missed = detail.predictions.iter().find(|entry| entry.id == MISSED);
    let missed = missed.expect("still counted");
    assert_eq!(
        (missed.outcome, &missed.outcome_text),
        (Outcome::Miss, &None)
    );

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn a_fact_shows_what_it_rests_on(pool: PgPool) -> sqlx::Result<()> {
    let repo = PgPersonProfileRepo::new(pool);

    let detail = repo.fact(&first(), FROM_BOTH).await?.expect("known");

    assert_eq!(detail.fact.status, FactStatus::Guess);
    assert_eq!(detail.fact.sources, vec![Source::Tasks, Source::Mail]);
    assert_eq!(detail.evidence[0].text, "a task");
    assert_eq!(detail.history[0].change, Change::Noticed);
    assert_eq!(detail.predictions[0].outcome, Outcome::Open);
    let since = "2026-12-30T12:00:00Z".parse().expect("a time");
    assert_eq!(repo.predictions(&first(), since).await?.len(), 1);

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn agreeing_keeps_the_evidence_and_rewriting_drops_it(pool: PgPool) -> sqlx::Result<()> {
    let repo = PgPersonProfileRepo::new(pool);

    assert!(repo.confirm(&first(), FROM_BOTH, None).await?);
    let agreed = repo.fact(&first(), FROM_BOTH).await?.expect("known");
    assert_eq!(agreed.fact.status, FactStatus::Confirmed);
    assert_eq!(agreed.fact.confidence, 100);
    assert_eq!(
        agreed.fact.sources,
        vec![Source::Tasks, Source::Mail, Source::Person]
    );
    assert_eq!((agreed.evidence.len(), agreed.predictions.len()), (2, 2));

    assert!(repo.confirm(&first(), FROM_BOTH, Some("mine")).await?);
    let rewritten = repo.fact(&first(), FROM_BOTH).await?.expect("known");
    assert_eq!(rewritten.fact.text, "mine");
    assert_eq!(rewritten.fact.sources, vec![Source::Person]);
    assert_eq!(
        (rewritten.evidence.len(), rewritten.predictions.len()),
        (0, 1)
    );
    let changes: Vec<_> = rewritten.history.iter().map(|entry| entry.change).collect();
    assert_eq!(
        changes,
        vec![Change::Corrected, Change::Confirmed, Change::Noticed]
    );

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn a_fact_keeps_a_bounded_history(pool: PgPool) -> sqlx::Result<()> {
    let repo = PgPersonProfileRepo::new(pool);

    for _ in 0..=MAX_HISTORY {
        repo.confirm(&first(), FROM_BOTH, None).await?;
    }

    let history = repo
        .fact(&first(), FROM_BOTH)
        .await?
        .expect("known")
        .history;
    assert_eq!(i64::try_from(history.len()), Ok(MAX_HISTORY));
    assert!(
        history
            .iter()
            .all(|entry| entry.change == Change::Confirmed)
    );

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn a_forgotten_fact_leaves_only_its_text(pool: PgPool) -> sqlx::Result<()> {
    let repo = PgPersonProfileRepo::new(pool);

    assert!(!repo.erase_forgotten(&first(), FROM_BOTH).await?);
    assert!(repo.forget(&first(), FROM_BOTH).await?);

    assert_eq!(repo.fact(&first(), FROM_BOTH).await?, None);
    assert!(!repo.confirm(&first(), FROM_BOTH, None).await?);
    let all = repo.facts(&first()).await?;
    assert!(all.facts.iter().all(|fact| fact.id != FROM_BOTH));
    assert_eq!(all.forgotten.len(), 1);
    assert_eq!(all.forgotten[0].text, "from both");
    let since = DateTime::<Utc>::UNIX_EPOCH;
    assert_eq!(repo.predictions(&first(), since).await?, Vec::new());

    assert!(repo.erase_forgotten(&first(), FROM_BOTH).await?);
    assert_eq!(repo.facts(&first()).await?.forgotten, Vec::new());

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn an_answer_is_stored_once(pool: PgPool) -> sqlx::Result<()> {
    let repo = PgPersonProfileRepo::new(pool);

    assert_eq!(
        repo.tell(&second(), &told("answer")).await?,
        TellOutcome::Off
    );
    for _ in 0..2 {
        assert_eq!(
            repo.tell(&first(), &told("answer")).await?,
            TellOutcome::Stored
        );
    }

    let facts = repo.facts(&first()).await?.facts;
    let answers: Vec<_> = facts
        .iter()
        .filter(|fact| fact.topic == Topic::SkillsStrong)
        .collect();
    assert_eq!(answers.len(), 1);
    assert_eq!(answers[0].status, FactStatus::Confirmed);

    // A repeated request must not bring back an answer the person deleted.
    repo.forget(&first(), answers[0].id).await?;
    repo.tell(&first(), &told("answer")).await?;
    assert_eq!(repo.facts(&first()).await?.facts.len(), 3);

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn a_full_profile_takes_no_more_answers(pool: PgPool) -> sqlx::Result<()> {
    sqlx::query!(
        r#"
        INSERT INTO person_profile_fact (id, user_id, topic, text, status, confidence)
        SELECT md5(number::TEXT)::UUID, 'macro|first@test.com', 'workRole', 'filler', 'guess', 10
        FROM generate_series(5, $1::INT) number
        "#,
        i32::try_from(MAX_FACTS).expect("a small limit"),
    )
    .execute(&pool)
    .await?;
    let repo = PgPersonProfileRepo::new(pool);

    assert_eq!(
        repo.tell(&first(), &told("answer")).await?,
        TellOutcome::Full
    );

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn a_topic_can_be_closed_and_opened(pool: PgPool) -> sqlx::Result<()> {
    let repo = PgPersonProfileRepo::new(pool);
    let topic = Topic::GoalsYear;

    assert!(!repo.set_topic_closed(&second(), topic, true).await?);
    assert!(repo.set_topic_closed(&first(), topic, true).await?);
    assert!(repo.set_topic_closed(&first(), topic, true).await?);
    assert_eq!(repo.facts(&first()).await?.closed_topics, vec![topic]);

    assert!(repo.set_topic_closed(&first(), topic, false).await?);
    assert_eq!(repo.facts(&first()).await?.closed_topics, Vec::new());

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn a_miss_weakens_the_fact_only_when_it_no_longer_holds(pool: PgPool) -> sqlx::Result<()> {
    let repo = PgPersonProfileRepo::new(pool);

    assert!(
        repo.explain(&first(), MISSED, Explanation::Exception)
            .await?
    );
    assert_eq!(stored_confidence(&repo).await?, Some(70));
    assert!(repo.explain(&first(), MISSED, Explanation::Changed).await?);
    assert_eq!(stored_confidence(&repo).await?, Some(20));

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_learned")
    )
)]
async fn nobody_reaches_the_profile_of_another_person(pool: PgPool) -> sqlx::Result<()> {
    let repo = PgPersonProfileRepo::new(pool);
    let other = second();
    let before = repo.facts(&first()).await?;

    // The other person's own profile must not open this one either.
    repo.start(&other, &start(&[])).await?;
    assert_eq!(repo.facts(&other).await?, Facts::default());
    assert_eq!(repo.fact(&other, FROM_MAIL).await?, None);
    assert!(!repo.confirm(&other, FROM_MAIL, Some("changed")).await?);
    assert!(!repo.forget(&other, FROM_MAIL).await?);
    assert!(!repo.explain(&other, MISSED, Explanation::Changed).await?);
    repo.forget(&first(), FROM_MAIL).await?;
    assert!(!repo.erase_forgotten(&other, FROM_MAIL).await?);
    repo.stop(&other).await?;

    let after = repo.facts(&first()).await?;
    assert_eq!(after.facts.len(), before.facts.len() - 1);
    assert_eq!(after.forgotten.len(), 1);

    Ok(())
}
