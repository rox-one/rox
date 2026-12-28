use rox_db_migrator::ROX_DB_MIGRATIONS;
use rox_event_broker_outbound::{
    kafka_event_publisher::KafkaEventPublisher, spawner::GlobalSpawner,
};

use super::*;
use crate::outbound::test_support::{bounds, column, ids};

const FIRST: &str = "00000000-0000-4000-8000-000000000001";
const SECOND: &str = "00000000-0000-4000-8000-000000000002";
const KEPT: &str = "00000000-0000-4000-8000-000000000003";
const LEFT: &str = "SELECT id::text FROM crm_record_removals ORDER BY id";

/// Nothing listens there: these removals hold no pipeline entries, so their
/// purge publishes nothing.
fn events() -> EventBroker {
    EventBroker::new(
        KafkaEventPublisher::new("localhost:1").unwrap(),
        GlobalSpawner,
    )
}

async fn seed(pool: &PgPool) {
    sqlx::raw_sql(
        "INSERT INTO rox_user (id, username, email, stripe_customer_id)
         VALUES ('00000000-0000-4000-8000-0000000000bb', 'u', 'owner@example.com', 's');
         INSERT INTO \"User\" (id, email, rox_user_id) VALUES
         ('macro|owner@example.com', 'owner@example.com', '00000000-0000-4000-8000-0000000000bb');
         INSERT INTO team (id, name, owner_id)
         VALUES ('00000000-0000-4000-8000-0000000000aa', 't', 'macro|owner@example.com');",
    )
    .execute(pool)
    .await
    .unwrap();
    for (id, purge_after) in [
        (FIRST, "2026-01-01"),
        (SECOND, "2026-03-03"),
        (KEPT, "2026-03-04"),
    ] {
        sqlx::query(
            "INSERT INTO crm_record_removals (id, team_id, removed_by, request_key, purge_after,
                 company_count, contact_count, kind, deleted_companies, deleted_contacts,
                 blocked_domains)
             VALUES ($1::uuid, '00000000-0000-4000-8000-0000000000aa', 'macro|owner@example.com',
                 $1::uuid, $2::timestamptz, 0, 0, 'deletion', '{}', '{}', '{}')",
        )
        .bind(id)
        .bind(format!("{purge_after} 00:00:00+00"))
        .execute(pool)
        .await
        .unwrap();
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn counts_removals_past_their_time(pool: PgPool) {
    seed(&pool).await;
    let due = due(&pool, &bounds(1)).await.unwrap();
    assert_eq!(due.count, 2);
    assert_eq!(ids(&due), [FIRST, SECOND]);
    assert_eq!(column(&pool, LEFT).await.len(), 3);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn erases_up_to_the_limit(pool: PgPool) {
    seed(&pool).await;
    let (run, finished) = erase(&pool, events(), &bounds(1)).await.unwrap();
    assert_eq!((run.erased, finished), (1, true));
    assert_eq!(column(&pool, LEFT).await, [SECOND, KEPT]);

    let (run, finished) = erase(&pool, events(), &bounds(10)).await.unwrap();
    assert_eq!((run.erased, finished), (1, true));
    assert_eq!(column(&pool, LEFT).await, [KEPT]);
}
