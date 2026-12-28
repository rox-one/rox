use std::sync::Mutex;

use rootcause::bail;
use rox_db_migrator::ROX_DB_MIGRATIONS;

use super::*;
use crate::outbound::test_support::{FakeEventBroker, at, bounds, column, ids};

#[derive(Default)]
struct FakeQueue {
    broken: bool,
    queued: Mutex<Vec<(String, DateTime<Utc>)>>,
}

impl TrashedDocumentQueue for FakeQueue {
    async fn enqueue(
        &self,
        document_ids: Vec<String>,
        trashed_before: DateTime<Utc>,
    ) -> Result<(), Report> {
        if self.broken {
            bail!("the queue is down");
        }
        self.queued
            .lock()
            .unwrap()
            .extend(document_ids.into_iter().map(|id| (id, trashed_before)));
        Ok(())
    }
}

async fn seed(pool: &PgPool) {
    sqlx::query(
        r#"INSERT INTO "Document" (id, name, owner, "deletedAt") VALUES
           ('oldest', 'a', 'macro|owner@example.com', '2026-01-01'),
           ('middle', 'b', 'macro|owner@example.com', '2026-01-02'),
           ('newest', 'c', 'macro|owner@example.com', '2026-01-03'),
           ('recent', 'd', 'macro|owner@example.com', '2026-02-02'),
           ('live', 'e', 'macro|owner@example.com', NULL)"#,
    )
    .execute(pool)
    .await
    .unwrap();
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn counts_expired_documents(pool: PgPool) {
    seed(&pool).await;
    let due = due(&pool, &bounds(1)).await.unwrap();
    assert_eq!(due.count, 3);
    assert_eq!(ids(&due), ["oldest", "middle", "newest"]);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn queues_the_oldest_with_the_cutoff_they_hold_for(pool: PgPool) {
    seed(&pool).await;
    let queue = FakeQueue::default();
    let run = erase(&pool, &FakeEventBroker::default(), &queue, &bounds(2))
        .await
        .unwrap();
    assert!(run.failed.is_empty());
    assert_eq!((run.erased, run.queued), (0, 2));
    let cutoff = at("2026-02-01T00:00:00Z");
    assert_eq!(
        *queue.queued.lock().unwrap(),
        [
            ("oldest".to_string(), cutoff),
            ("middle".to_string(), cutoff)
        ]
    );
    assert_eq!(
        column(&pool, r#"SELECT id FROM "Document""#).await.len(),
        5,
        "the storage service erases, not this program"
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_document_without_its_event_is_not_queued(pool: PgPool) {
    seed(&pool).await;
    let events = FakeEventBroker {
        refuse: vec!["middle"],
        ..Default::default()
    };
    let queue = FakeQueue::default();
    let run = erase(&pool, &events, &queue, &bounds(10)).await.unwrap();
    assert_eq!((run.queued, run.failed), (2, vec!["middle".to_string()]));
    let queued = queue.queued.lock().unwrap();
    assert!(queued.iter().all(|(id, _)| id != "middle"));
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_broken_queue_fails_its_documents(pool: PgPool) {
    seed(&pool).await;
    let queue = FakeQueue {
        broken: true,
        ..Default::default()
    };
    let run = erase(&pool, &FakeEventBroker::default(), &queue, &bounds(10))
        .await
        .unwrap();
    assert_eq!(run.queued, 0);
    assert_eq!(run.failed, ["oldest", "middle", "newest"]);
}
