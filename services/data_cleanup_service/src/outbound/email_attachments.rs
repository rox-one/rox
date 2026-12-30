//! Stored copies of email attachments whose email is gone. The email workers
//! erase the file and then its row, so this job queues them. They don't look for
//! other uses of the file, so a copy that is still shown somewhere is held here.

#[cfg(test)]
mod test;

use std::collections::HashMap;

use chrono::{DateTime, Utc};
use rootcause::{Report, bail, prelude::IntoRootcause as _};
use sqlx::PgPool;
use sqs_client::email::SFSDeleteMessage;
use uuid::Uuid;

use super::stored_file_uses;
use crate::domain::{Bounds, Candidate, Due, Erased};

struct Orphan {
    id: Uuid,
    sfs_id: Uuid,
    created_at: DateTime<Utc>,
}

/// The copies whose email is gone, oldest first.
struct Orphans {
    unused: Vec<Orphan>,
    /// Copies whose file something else still shows.
    used: u64,
}

async fn orphans(pool: &PgPool, bounds: &Bounds) -> Result<Orphans, Report> {
    let all = sqlx::query_as!(
        Orphan,
        r#"SELECT id, sfs_id, created_at FROM email_attachments_sfs
           WHERE attachment_id IS NULL ORDER BY created_at, id"#,
    )
    .fetch_all(pool)
    .await?;
    if all.is_empty() {
        return Ok(Orphans {
            unused: all,
            used: 0,
        });
    }
    let mut files: HashMap<Uuid, ()> = all.iter().map(|orphan| (orphan.sfs_id, ())).collect();
    let candidates: Vec<Uuid> = files.keys().copied().collect();
    let attached = sqlx::query_scalar!(
        r#"SELECT sfs_id FROM email_attachments_sfs
           WHERE attachment_id IS NOT NULL AND sfs_id = ANY($1)"#,
        &candidates
    )
    .fetch_all(pool)
    .await?;
    for file in attached {
        files.remove(&file);
    }
    if !stored_file_uses::drop_used(pool, bounds, &mut files).await? {
        // A file not looked for everywhere may be in use.
        bail!("the time ran out before every email was searched, nothing was decided");
    }
    let total = all.len();
    let unused: Vec<_> = all
        .into_iter()
        .filter(|orphan| files.contains_key(&orphan.sfs_id))
        .collect();
    Ok(Orphans {
        used: (total - unused.len()) as u64,
        unused,
    })
}

/// The stored copies that may be erased now.
pub async fn due(pool: &PgPool, bounds: &Bounds) -> Result<Due, Report> {
    let orphans = orphans(pool, bounds).await?;
    Ok(Due {
        count: orphans.unused.len() as u64,
        held: orphans.used,
        oldest: orphans
            .unused
            .into_iter()
            .take(bounds.list as usize)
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
    let orphans = orphans(pool, bounds).await?;
    for orphan in orphans.unused.into_iter().take(bounds.limit as usize) {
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
