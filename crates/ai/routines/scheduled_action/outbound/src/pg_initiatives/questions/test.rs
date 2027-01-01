use chrono::Duration;
use rox_db_migrator::ROX_DB_MIGRATIONS;
use scheduled_action_core::initiative::questions::Question;
use sqlx::PgPool;

use super::super::test::{agents, noon, user};
use super::*;
use crate::pg_bot_routines::test::insert_agent;
use crate::pg_scheduled_action_repo::test::{USER_A, USER_B};

async fn switch_on(pool: &PgPool, owner: &str) {
    sqlx::query!(
        "INSERT INTO person_profile (user_id, time_zone, language) VALUES ($1, 'UTC', 'en')",
        owner
    )
    .execute(pool)
    .await
    .unwrap();
}

fn new(topic: &str, at: DateTime<Utc>) -> NewQuestion {
    NewQuestion {
        id: rox_uuid::generate_uuid_v7(),
        message_id: rox_uuid::generate_uuid_v7(),
        question: Question {
            topic: topic.into(),
            text: "When do you plan?".into(),
            reason: "You moved it twice.".into(),
            options: vec!["Monday".into(), "Friday".into()],
        },
        at,
    }
}

/// `USER_A`'s personal bot, whose profile is on.
async fn known(pool: &PgPool) -> (PgInitiatives, BotId) {
    let (bot, _) = agents(pool).await;
    switch_on(pool, USER_A).await;
    (PgInitiatives::new(pool.clone()), bot)
}

/// Ask about `topic` on the day `at` starts.
async fn ask(store: &PgInitiatives, bot: BotId, topic: &str, at: DateTime<Utc>) -> Option<Uuid> {
    let new = new(topic, at);
    let taken = store.take(&user(USER_A), bot, &new, at).await.unwrap();
    taken.then_some(new.id)
}

async fn settle(store: &PgInitiatives, question: Uuid) {
    let settled = store.settle(question, QuestionState::Answered).await;
    assert!(settled.unwrap());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_question_is_its_owners_only_and_answered_once(pool: PgPool) {
    let (store, bot) = known(&pool).await;
    let today = noon("2026-09-22");
    let id = ask(&store, bot, "rhythm", today).await.unwrap();

    let recent = store.recent(&user(USER_A), bot).await.unwrap().unwrap();
    assert_eq!(recent.len(), 1);
    assert_eq!(recent[0].id, id);
    assert_eq!(recent[0].text, "When do you plan?");
    assert_eq!(recent[0].options, ["Monday", "Friday"]);
    assert_eq!(recent[0].state, QuestionState::Open);
    let found = store.find(&user(USER_A), id).await.unwrap();
    assert_eq!(found.as_ref(), Some(&recent[0]));

    assert_eq!(store.recent(&user(USER_B), bot).await.unwrap(), None);
    assert_eq!(store.find(&user(USER_B), id).await.unwrap(), None);

    settle(&store, id).await;
    assert!(!store.settle(id, QuestionState::Closed).await.unwrap());
    let found = store.find(&user(USER_A), id).await.unwrap().unwrap();
    assert_eq!(found.state, QuestionState::Answered);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn the_limits_count_all_of_an_owners_bots(pool: PgPool) {
    let (store, bot) = known(&pool).await;
    let other = insert_agent(&pool, USER_A, "max", "in_memory").await;
    let day = |day| noon("2026-09-22") + Duration::days(day);

    let first = ask(&store, bot, "rhythm", day(0)).await.unwrap();
    assert_eq!(ask(&store, other, "goals", day(1)).await, None, "it waits");
    settle(&store, first).await;
    assert_eq!(ask(&store, other, "goals", day(0)).await, None, "one a day");
    assert_eq!(ask(&store, other, "rhythm", day(1)).await, None, "again");
    for (at, topic) in [(1, "goals"), (2, "tools")] {
        let id = ask(&store, other, topic, day(at)).await.unwrap();
        settle(&store, id).await;
    }
    assert_eq!(ask(&store, bot, "people", day(6)).await, None, "three");
    let asked = store.asked(&user(USER_A), day(6)).await.unwrap();
    assert_eq!((asked.today, asked.this_week, asked.waiting), (0, 3, false));
    let last = ask(&store, bot, "people", day(7)).await.unwrap();

    // What could not be posted doesn't count.
    store.give_back(last).await.unwrap();
    assert!(ask(&store, bot, "people", day(7)).await.is_some());
    // One nobody answers holds the next back for seven days.
    assert_eq!(ask(&store, bot, "work", day(13)).await, None);
    assert!(ask(&store, bot, "work", day(14)).await.is_some());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn bots_that_ask_at_once_ask_one_question(pool: PgPool) {
    let (store, bot) = known(&pool).await;
    let today = noon("2026-09-22");
    let (one, two) = tokio::join!(
        ask(&store, bot, "rhythm", today),
        ask(&store, bot, "goals", today)
    );
    assert!(one.is_some() != two.is_some());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn without_a_profile_nothing_is_asked_or_kept(pool: PgPool) {
    let (bot, _) = agents(&pool).await;
    let store = PgInitiatives::new(pool.clone());
    let today = noon("2026-09-22");
    assert_eq!(ask(&store, bot, "rhythm", today).await, None);

    switch_on(&pool, USER_A).await;
    assert!(ask(&store, bot, "rhythm", today).await.is_some());
    sqlx::query!("DELETE FROM person_profile")
        .execute(&pool)
        .await
        .unwrap();
    let asked = store.asked(&user(USER_A), today).await.unwrap();
    assert_eq!(asked, Asked::default());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_deleted_bot_leaves_only_the_topic(pool: PgPool) {
    let (store, bot) = known(&pool).await;
    let today = noon("2026-09-22");
    let id = ask(&store, bot, "rhythm", today).await.unwrap();
    store.delete_for_bot(bot).await.unwrap();

    assert_eq!(store.find(&user(USER_A), id).await.unwrap(), None);
    let asked = store.asked(&user(USER_A), today).await.unwrap();
    assert_eq!(asked.topics, ["rhythm"]);
    assert!(!asked.waiting);
    let left = sqlx::query!("SELECT question, options FROM bot_initiative_question")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(left.question.is_empty() && left.options.is_empty());
}
