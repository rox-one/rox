use std::sync::Mutex;

use rootcause::bail;
use rox_db_migrator::ROX_DB_MIGRATIONS;

use super::*;
use crate::outbound::test_support::{bounds, column, ids};

const FIRST: Uuid = Uuid::from_u128(1);
const SECOND: Uuid = Uuid::from_u128(2);

#[derive(Default)]
struct FakeQueue {
    refuse: Option<Uuid>,
    queued: Mutex<Vec<Uuid>>,
}

impl StoredFileQueue for FakeQueue {
    async fn enqueue(&self, db_id: Uuid, _: Uuid) -> Result<(), Report> {
        if self.refuse == Some(db_id) {
            bail!("refused");
        }
        self.queued.lock().unwrap().push(db_id);
        Ok(())
    }
}

async fn seed(pool: &PgPool) {
    // The third is still attached; its email is left out of the fixture.
    let mut tx = pool.begin().await.unwrap();
    sqlx::query("SET LOCAL session_replication_role = replica")
        .execute(&mut *tx)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO email_attachments_sfs (id, attachment_id, sfs_id, created_at) VALUES
         ($2, NULL, $3, '2026-01-02'),
         ($1, NULL, $4, '2026-01-01'),
         ($5, $6, $7, '2026-01-01')",
    )
    .bind(FIRST)
    .bind(SECOND)
    .bind(Uuid::now_v7())
    .bind(Uuid::now_v7())
    .bind(Uuid::now_v7())
    .bind(Uuid::now_v7())
    .bind(Uuid::now_v7())
    .execute(&mut *tx)
    .await
    .unwrap();
    tx.commit().await.unwrap();
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn queues_only_orphans_up_to_the_limit(pool: PgPool) {
    seed(&pool).await;
    let due = due(&pool, &bounds(1)).await.unwrap();
    assert_eq!(due.count, 2);
    assert_eq!(ids(&due), [FIRST.to_string(), SECOND.to_string()]);

    let queue = FakeQueue::default();
    let run = erase(&pool, &queue, &bounds(1)).await.unwrap();
    assert_eq!((run.erased, run.queued), (0, 1));
    assert_eq!(*queue.queued.lock().unwrap(), [FIRST]);
    let rows = column(&pool, "SELECT id::text FROM email_attachments_sfs").await;
    assert_eq!(rows.len(), 3, "the email workers erase, not this program");
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_refused_one_does_not_stop_the_next(pool: PgPool) {
    seed(&pool).await;
    let queue = FakeQueue {
        refuse: Some(FIRST),
        ..Default::default()
    };
    let run = erase(&pool, &queue, &bounds(10)).await.unwrap();
    assert_eq!((run.queued, run.failed), (1, vec![FIRST.to_string()]));
}

/// Give the two orphans known files, and return them.
async fn name_files(pool: &PgPool) -> [Uuid; 2] {
    let files = [Uuid::from_u128(0xa1), Uuid::from_u128(0xa2)];
    for (row, file) in [FIRST, SECOND].into_iter().zip(files) {
        sqlx::query("UPDATE email_attachments_sfs SET sfs_id = $2 WHERE id = $1")
            .bind(row)
            .bind(file)
            .execute(pool)
            .await
            .unwrap();
    }
    files
}

async fn assert_first_is_held(pool: &PgPool) {
    let before = due(pool, &bounds(10)).await.unwrap();
    assert_eq!((before.count, before.held), (1, 1));
    assert_eq!(ids(&before), [SECOND.to_string()]);
    let queue = FakeQueue::default();
    erase(pool, &queue, &bounds(10)).await.unwrap();
    assert_eq!(*queue.queued.lock().unwrap(), [SECOND]);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn holds_a_file_another_attachment_uses(pool: PgPool) {
    seed(&pool).await;
    let [used, _] = name_files(&pool).await;
    sqlx::query("UPDATE email_attachments_sfs SET sfs_id = $1 WHERE attachment_id IS NOT NULL")
        .bind(used)
        .execute(&pool)
        .await
        .unwrap();
    assert_first_is_held(&pool).await;
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn holds_a_file_an_email_shows(pool: PgPool) {
    seed(&pool).await;
    let [used, _] = name_files(&pool).await;
    let mut tx = pool.begin().await.unwrap();
    sqlx::query("SET LOCAL session_replication_role = replica")
        .execute(&mut *tx)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO email_messages (id, thread_id, link_id, body_html_sanitized)
         VALUES ($1, $1, $1, $2)",
    )
    .bind(Uuid::now_v7())
    .bind(format!("<img src=\"https://files.example/file/{used}\">"))
    .execute(&mut *tx)
    .await
    .unwrap();
    tx.commit().await.unwrap();
    assert_first_is_held(&pool).await;
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn decides_nothing_when_the_time_is_up(pool: PgPool) {
    seed(&pool).await;
    let late = Bounds {
        stop_at: std::time::Instant::now(),
        ..bounds(10)
    };
    assert!(due(&pool, &late).await.is_err());
}
