//! Stored copies of email attachments whose email is gone. The email workers
//! erase the file and then its row, so this job queues them.

#[cfg(test)]
mod test;

use chrono::{DateTime, Utc};
use rootcause::{Report, prelude::IntoRootcause as _};
use sqlx::PgPool;
use sqs_client::email::SFSDeleteMessage;
use uuid::Uuid;

use crate::domain::{Bounds, Candidate, Due, Erased};

struct Orphan {
    id: Uuid,
    sfs_id: Uuid,
    created_at: DateTime<Utc>,
}

async fn orphans(pool: &PgPool, limit: u32) -> Result<Vec<Orphan>, Report> {
    Ok(sqlx::query_as!(
        Orphan,
        r#"SELECT id, sfs_id, created_at FROM email_attachments_sfs
           WHERE attachment_id IS NULL ORDER BY created_at, id LIMIT $1"#,
        i64::from(limit)
    )
    .fetch_all(pool)
    .await?)
}

/// The stored copies that may be erased now.
pub async fn due(pool: &PgPool, bounds: &Bounds) -> Result<Due, Report> {
    let count = sqlx::query_scalar!(
        r#"SELECT count(*) AS "count!" FROM email_attachments_sfs WHERE attachment_id IS NULL"#
    )
    .fetch_one(pool)
    .await?;
    Ok(Due {
        count: count.unsigned_abs(),
        held: 0,
        oldest: orphans(pool, bounds.list)
            .await?
            .into_iter()
            .map(|orphan| Candidate {
                id: orphan.id.to_string(),
                since: Some(orphan.created_at),
            })
            .collect(),
    })
}

/// The email workers' queue of stored files to erase.
pub trait StoredFileQueue: Sync {
    /// Queue one stored attachment.
    fn enqueue(&self, db_id: Uuid, sfs_id: Uuid)
    -> impl Future<Output = Result<(), Report>> + Send;
}

impl StoredFileQueue for sqs_client::SQS {
    async fn enqueue(&self, db_id: Uuid, sfs_id: Uuid) -> Result<(), Report> {
        self.enqueue_sfs_delete_message(SFSDeleteMessage { db_id, sfs_id })
            .await
            .into_rootcause()
    }
}

/// Queue the oldest orphans.
#[tracing::instrument(name = "data_cleanup.email_attachments", skip_all, err)]
pub async fn erase<Q: StoredFileQueue>(
    pool: &PgPool,
    queue: &Q,
    bounds: &Bounds,
) -> Result<Erased, Report> {
    let mut run = Erased::default();
    for orphan in orphans(pool, bounds.limit).await? {
        if bounds.out_of_time() {
            break;
        }
        match queue.enqueue(orphan.id, orphan.sfs_id).await {
            Ok(()) => run.queued += 1,
            Err(error) => {
                tracing::error!(db_id = %orphan.id, error = ?error, "a stored attachment could not be queued");
                run.failed.push(orphan.id.to_string());
            }
        }
    }
    Ok(run)
}
