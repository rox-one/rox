use agent_inmem_core::bot_context::BotContexts as _;
use person_profile_core::models::{Area, Source, Start};
use person_profile_core::service::PersonProfileServiceImpl;
use person_profile_outbound::pg_person_profile_repo::PgPersonProfileRepo;
use rox_db_migrator::ROX_DB_MIGRATIONS;
use scheduled_action_core::initiative::Look;
use sqlx::PgPool;

use super::super::request::{Known, writing};
use super::*;
use crate::bot_turn_context::test as turn;
use crate::scheduling::readers::Wording;

fn fact(text: &str, status: FactStatus, confidence: u8) -> Fact {
    Fact {
        id: rox_uuid::generate_uuid_v7(),
        topic: Topic::WorkRole,
        area: Area::Work,
        text: text.into(),
        status,
        confidence,
        sources: Vec::new(),
        noticed_at: chrono::Utc::now(),
        supported_at: chrono::Utc::now(),
    }
}

#[test]
fn what_the_owner_confirmed_comes_first_and_weak_guesses_stay_out() {
    let known = surest(vec![
        fact("weak", FactStatus::Guess, SURE_ENOUGH - 1),
        fact("likely", FactStatus::Guess, 90),
        fact("possible", FactStatus::Guess, SURE_ENOUGH),
        fact("theirs", FactStatus::Confirmed, 40),
    ]);
    let known: Vec<_> = known
        .iter()
        .map(|one| (one.text.as_str(), one.confirmed))
        .collect();
    assert_eq!(
        known,
        [("theirs", true), ("likely", false), ("possible", false)]
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn an_answer_fills_a_gap_of_a_profile_that_is_on(pool: PgPool) {
    let id = uuid::Uuid::from_u128(1);
    sqlx::query!(
        "INSERT INTO rox_user (id, username, email, stripe_customer_id)
         VALUES ($1, 'first', 'first@test.com', 'cus_first')",
        id,
    )
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query!(
        r#"INSERT INTO "User" (id, email, rox_user_id)
           VALUES ('macro|first@test.com', 'first@test.com', $1)"#,
        id,
    )
    .execute(&pool)
    .await
    .unwrap();
    let owner = RoxUserIdStr::parse_from_str("macro|first@test.com").unwrap();
    let service = PersonProfileServiceImpl::new(PgPersonProfileRepo::new(pool));
    let profile = LivingProfiles(service);
    let topic = Topic::WorkRole.to_string();
    let tell = || profile.remember(&owner, &topic, "Your role? Lead".into(), id);

    let known = profile.understanding(&owner).await.unwrap();
    assert_eq!(known, Understanding::default(), "off");
    assert_eq!(tell().await.unwrap(), Remembered::Off);
    assert!(!profile.close_topic(&owner, &topic).await.unwrap());

    let start = Start {
        sources: vec![Source::Tasks],
        time_zone: "Europe/Moscow".into(),
        language: "ru".into(),
    };
    profile.0.start(&owner, start).await.unwrap();
    let missing =
        |known: &Understanding, topic: &str| known.gaps.iter().any(|gap| gap.topic == topic);
    let known = profile.understanding(&owner).await.unwrap();
    assert!(missing(&known, &topic));

    for _ in 0..2 {
        assert_eq!(tell().await.unwrap(), Remembered::Kept);
    }
    let known = profile.understanding(&owner).await.unwrap();
    assert!(!missing(&known, &topic));
    let told = KnownFact {
        text: "Your role? Lead".into(),
        confirmed: true,
    };
    assert_eq!(known.facts, [told]);

    let goals = Topic::GoalsWeek.to_string();
    assert!(missing(&known, &goals));
    assert!(profile.close_topic(&owner, &goals).await.unwrap());
    let known = profile.understanding(&owner).await.unwrap();
    assert!(!missing(&known, &goals));
    assert!(profile.close_topic(&owner, "unknown").await.is_err());
}

/// An ordinary conversation goes to models that may train on it. It is told the
/// bot's last proposal: here the worst one, which repeats all the writer heard.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn no_fact_or_answer_reaches_an_ordinary_turn(pool: PgPool) {
    let (session, bot_id) = turn::session(&pool, "in-memory").await;
    let owner = turn::owner();
    let service = PersonProfileServiceImpl::new(PgPersonProfileRepo::new(pool.clone()));
    let start = Start {
        sources: vec![Source::Tasks],
        time_zone: "Europe/Moscow".into(),
        language: "en".into(),
    };
    service.start(&owner, start).await.unwrap();
    let profile = LivingProfiles(service);
    let topic = Topic::WorkRole.to_string();
    let question = uuid::Uuid::from_u128(7);
    sqlx::query(
        "INSERT INTO bot_initiative_question
             (id, user_id, bot_id, message_id, topic, question, options, state, asked_at)
         VALUES ($1, $2, $3, $1, $4, 'Your role?', '{}', 'answered', now())",
    )
    .bind(question)
    .bind(owner.as_ref())
    .bind(bot_id.as_uuid())
    .bind(&topic)
    .execute(&pool)
    .await
    .unwrap();
    let said = "Your role? Lighthouse keeper".to_owned();
    let kept = profile.remember(&owner, &topic, said, question).await;
    assert_eq!(kept.unwrap(), Remembered::Kept);

    let known = profile.understanding(&owner).await.unwrap();
    assert!(known.facts[0].text.contains("Lighthouse keeper"));
    let bot = super::super::test::bot();
    let known = Known {
        bot: &bot,
        notes: &[],
        refused: &[],
        owner: &known,
        wording: Wording::English,
    };
    sqlx::query(
        "INSERT INTO bot_background_initiative (bot_id, enabled, last_proposal, last_proposed_at)
         VALUES ($1, true, $2, now())",
    )
    .bind(bot_id.as_uuid())
    .bind(writing(&known, &Look::Scheduled, 0).concat())
    .execute(&pool)
    .await
    .unwrap();

    let context = turn::contexts(&pool)
        .for_turn(session, &owner, bot_id)
        .await;
    let told = [
        context.standing("Max", "max"),
        context.memories(None),
        context.state(),
    ]
    .concat();
    assert!(told.contains("The kinds you may bring"), "{told}");
    assert!(!told.contains("Lighthouse keeper"), "{told}");
}
