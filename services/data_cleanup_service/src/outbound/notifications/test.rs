use notification_outbound::retention::PgNotificationRetentionRepository;
use rox_db_migrator::ROX_DB_MIGRATIONS;

use super::*;
use crate::outbound::{session, test_support::column};

/// The retention policy reads the database's clock, so ages are relative.
async fn seed(pool: &PgPool) {
    sqlx::query(
        "INSERT INTO notification (id, notification_event_type, event_item_id, event_item_type,
             service_sender, created_at)
         SELECT gen_random_uuid(), 'mention', CASE WHEN n <= 120 THEN 'old' ELSE 'new' END,
             'document', 'test',
             now() AT TIME ZONE 'utc' - CASE WHEN n <= 120 THEN interval '31 days'
                                             ELSE interval '29 days' END
         FROM generate_series(1, 125) AS n",
    )
    .execute(pool)
    .await
    .unwrap();
}

async fn bounds(pool: &PgPool, limit: u32) -> Bounds {
    Bounds {
        now: session::now(pool).await.unwrap(),
        ..crate::outbound::test_support::bounds(limit)
    }
}

const LEFT: &str = "SELECT event_item_id FROM notification";

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn counts_the_whole_backlog(pool: PgPool) {
    seed(&pool).await;
    let due = due(&pool, &bounds(&pool, 1).await).await.unwrap();
    assert_eq!((due.count, due.oldest.len()), (120, 100));
    assert_eq!(column(&pool, LEFT).await.len(), 125);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn the_limit_holds_across_batches(pool: PgPool) {
    seed(&pool).await;
    let repository = || PgNotificationRetentionRepository::new(pool.clone());
    let run = erase(repository(), &bounds(&pool, 110).await)
        .await
        .unwrap();
    assert_eq!(run.erased, 110);
    assert_eq!(column(&pool, LEFT).await.len(), 15);

    let run = erase(repository(), &bounds(&pool, 500).await)
        .await
        .unwrap();
    assert_eq!(run.erased, 10);
    assert_eq!(column(&pool, LEFT).await, ["new"; 5]);
}
