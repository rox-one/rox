use rox_db_migrator::ROX_DB_MIGRATIONS;

use super::*;
use crate::outbound::test_support::{FakeEventBroker, bounds, column, ids};

const OLDEST: &str = "00000000-0000-4000-8000-000000000001";
const MIDDLE: &str = "00000000-0000-4000-8000-000000000002";
const NEWEST: &str = "00000000-0000-4000-8000-000000000003";
const RECENT: &str = "00000000-0000-4000-8000-000000000004";
const LIVE: &str = "00000000-0000-4000-8000-000000000005";

async fn seed(pool: &PgPool) {
    for (id, deleted_at) in [
        (OLDEST, Some("2026-01-01")),
        (MIDDLE, Some("2026-01-02")),
        (NEWEST, Some("2026-02-01")),
        (RECENT, Some("2026-02-02")),
        (LIVE, None),
    ] {
        sqlx::query(
            r#"INSERT INTO "Chat" (id, "userId", name, "deletedAt")
               VALUES ($1, 'macro|owner@example.com', 'c', $2::timestamp)"#,
        )
        .bind(id)
        .bind(deleted_at)
        .execute(pool)
        .await
        .unwrap();
    }
}

const LEFT: &str = r#"SELECT id FROM "Chat" ORDER BY id"#;

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn counting_changes_nothing(pool: PgPool) {
    seed(&pool).await;
    let due = due(&pool, &bounds(1)).await.unwrap();
    assert_eq!(due.count, 3);
    assert_eq!(ids(&due), [OLDEST, MIDDLE, NEWEST]);
    assert_eq!(column(&pool, LEFT).await.len(), 5);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn erases_the_oldest_up_to_the_limit(pool: PgPool) {
    seed(&pool).await;
    let events = FakeEventBroker::default();
    let run = erase(&pool, &events, &bounds(2)).await.unwrap();
    assert_eq!(run.erased, 2);
    assert_eq!(column(&pool, LEFT).await, [NEWEST, RECENT, LIVE]);
    assert_eq!(events.published(), [OLDEST, MIDDLE]);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn one_failure_keeps_its_chat_and_not_the_others(pool: PgPool) {
    seed(&pool).await;
    let events = FakeEventBroker {
        refuse: vec![OLDEST],
        ..Default::default()
    };
    let run = erase(&pool, &events, &bounds(10)).await.unwrap();
    assert_eq!((run.erased, run.failed), (2, vec![OLDEST.to_string()]));
    assert_eq!(column(&pool, LEFT).await, [OLDEST, RECENT, LIVE]);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_chat_restored_after_listing_stays(pool: PgPool) {
    seed(&pool).await;
    let events = FakeEventBroker::default();
    let cutoff = bounds(1).trash_cutoff();
    assert!(!erase_one(&pool, &events, LIVE, cutoff).await.unwrap());
    assert!(!erase_one(&pool, &events, RECENT, cutoff).await.unwrap());
    assert!(events.published().is_empty());
    assert_eq!(column(&pool, LEFT).await.len(), 5);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn no_chat_starts_after_the_time_is_up(pool: PgPool) {
    seed(&pool).await;
    let mut bounds = bounds(10);
    bounds.stop_at = std::time::Instant::now();
    let run = erase(&pool, &FakeEventBroker::default(), &bounds)
        .await
        .unwrap();
    assert_eq!(run, Erased::default());
    assert_eq!(column(&pool, LEFT).await.len(), 5);
}
