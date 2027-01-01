use person_profile_core::models::{Area, Source, Start};
use person_profile_core::service::PersonProfileServiceImpl;
use person_profile_outbound::pg_person_profile_repo::PgPersonProfileRepo;
use rox_db_migrator::ROX_DB_MIGRATIONS;
use sqlx::PgPool;

use super::*;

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
