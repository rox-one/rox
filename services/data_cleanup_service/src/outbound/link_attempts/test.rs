use rox_db_migrator::ROX_DB_MIGRATIONS;

use super::*;
use crate::outbound::{session, test_support};

/// The delete reads the database's clock, so ages are relative.
async fn seed(pool: &PgPool) {
    sqlx::raw_sql(
        "INSERT INTO rox_user (id, username, email, stripe_customer_id)
         VALUES ('00000000-0000-4000-8000-000000000001', 'u', 'owner@example.com', 's');
         INSERT INTO in_progress_user_link (id, rox_user_id, created_at, identity_link_created)
         SELECT gen_random_uuid(), '00000000-0000-4000-8000-000000000001',
             now() AT TIME ZONE 'utc' - age, linked
         FROM (VALUES (interval '25 hours', false), (interval '25 hours', true),
                      (interval '23 hours', false)) AS attempt(age, linked);
         INSERT INTO in_progress_email_link (id, email, rox_user_id, created_at)
         SELECT gen_random_uuid(), 'a' || age, '00000000-0000-4000-8000-000000000001',
             now() AT TIME ZONE 'utc' - age
         FROM (VALUES (interval '25 hours'), (interval '23 hours')) AS attempt(age);",
    )
    .execute(pool)
    .await
    .unwrap();
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn erases_day_old_attempts_and_holds_linked_ones(pool: PgPool) {
    seed(&pool).await;
    let bounds = Bounds {
        now: session::now(&pool).await.unwrap(),
        ..test_support::bounds(500)
    };
    let before = due(&pool, &bounds).await.unwrap();
    assert_eq!((before.count, before.held), (2, 1));

    assert_eq!(erase(&pool, &bounds).await.unwrap().erased, 2);

    let after = due(&pool, &bounds).await.unwrap();
    assert_eq!((after.count, after.held), (0, 1));
    let left: i64 = sqlx::query_scalar(
        "SELECT (SELECT count(*) FROM in_progress_user_link)
              + (SELECT count(*) FROM in_progress_email_link)",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(left, 3);
}
