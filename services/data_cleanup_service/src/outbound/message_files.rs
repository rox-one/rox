//! Uploaded files of deleted messages, and of attachments an edit took away.
//!
//! The message gives up its attachment rows and records their files in
//! `comms_removed_files`. A day later this job looks for each file everywhere
//! else, because a forwarded message, a document or a profile may show the same
//! one, and erases it only when it is found nowhere.

mod document_uses;
mod table_uses;
#[cfg(test)]
mod test;

use std::collections::HashMap;

use chrono::{DateTime, Utc};
use futures::{StreamExt as _, TryStreamExt as _, stream};
use rootcause::{Report, bail, prelude::IntoRootcause as _};
use sqlx::PgPool;
use static_file_service_client::StaticFileServiceClient;
use uuid::Uuid;

use super::email_pictures::StoredFiles;
use crate::domain::{Bounds, Candidate, Due, Erased};
use document_uses::DocumentContents;

/// The most files one run looks for.
const MAX_CANDIDATES: i64 = 1_000;
/// Files whose owner is asked for at once.
const CONCURRENT_LOOKUPS: usize = 4;

/// Tells who uploaded a file.
pub trait FileOwners: Sync {
    /// The user who uploaded it; `None` when the service doesn't have the file.
    fn owner(&self, file: Uuid) -> impl Future<Output = Result<Option<String>, Report>> + Send;
}

impl FileOwners for StaticFileServiceClient {
    async fn owner(&self, file: Uuid) -> Result<Option<String>, Report> {
        Ok(self
            .get_file_metadata(&file.to_string())
            .await
            .into_rootcause()?
            .map(|metadata| metadata.owner_id))
    }
}

/// A file that messages let go of.
struct RemovedFile {
    /// Who sent those messages.
    senders: Vec<String>,
    attached_at: DateTime<Utc>,
    check_at: DateTime<Utc>,
}

/// What became of the files that were due for a look.
#[derive(Default)]
struct Checked {
    /// Nothing shows them. Oldest first.
    unused: Vec<(DateTime<Utc>, Uuid)>,
    /// Something shows them, or the file service doesn't know them.
    kept: Vec<Uuid>,
    /// Someone else uploaded them: a message can name any file.
    foreign: Vec<Uuid>,
}

async fn check<F: FileOwners, C: DocumentContents>(
    pool: &PgPool,
    owners: &F,
    contents: &C,
    bounds: &Bounds,
) -> Result<Checked, Report> {
    let rows = sqlx::query!(
        r#"SELECT file_id, array_agg(user_id) AS "senders!",
               min(attached_at) AS "attached_at!", max(check_at) AS "check_at!"
           FROM comms_removed_files
           GROUP BY file_id HAVING max(check_at) <= $1
           ORDER BY max(check_at), file_id LIMIT $2"#,
        bounds.now,
        MAX_CANDIDATES
    )
    .fetch_all(pool)
    .await?;
    let mut files: HashMap<Uuid, RemovedFile> = rows
        .into_iter()
        .map(|row| {
            let file = RemovedFile {
                senders: row.senders,
                attached_at: row.attached_at,
                check_at: row.check_at,
            };
            (row.file_id, file)
        })
        .collect();

    let mut checked = Checked::default();
    let candidates: Vec<Uuid> = files.keys().copied().collect();
    let owned: Vec<(Uuid, Option<String>)> = stream::iter(candidates.iter().copied())
        .map(|file| async move { Ok::<_, Report>((file, owners.owner(file).await?)) })
        .buffer_unordered(CONCURRENT_LOOKUPS)
        .try_collect()
        .await?;
    for (file, owner) in owned {
        match owner {
            None => {
                files.remove(&file);
            }
            Some(owner) if !files[&file].senders.contains(&owner) => {
                files.remove(&file);
                checked.foreign.push(file);
            }
            Some(_) => {}
        }
    }

    if !(table_uses::drop_named_in_tables(pool, bounds, &mut files).await?
        && document_uses::drop_shown_in_documents(pool, contents, bounds, &mut files).await?)
    {
        // A file not looked for everywhere may be in use.
        bail!("the time ran out before everything was searched, nothing was decided");
    }
    checked.kept = candidates
        .into_iter()
        .filter(|file| !files.contains_key(file) && !checked.foreign.contains(file))
        .collect();
    checked.unused = files
        .into_iter()
        .map(|(id, file)| (file.check_at, id))
        .collect();
    checked.unused.sort_unstable();
    Ok(checked)
}

/// The files that may be erased now.
pub async fn due<F: FileOwners, C: DocumentContents>(
    pool: &PgPool,
    owners: &F,
    contents: &C,
    bounds: &Bounds,
) -> Result<Due, Report> {
    let checked = check(pool, owners, contents, bounds).await?;
    Ok(Due {
        count: checked.unused.len() as u64,
        held: (checked.kept.len() + checked.foreign.len()) as u64,
        oldest: checked
            .unused
            .into_iter()
            .take(bounds.list as usize)
            .map(|(since, file)| Candidate {
                id: file.to_string(),
                since: Some(since),
            })
            .collect(),
    })
}

/// Erase the files nothing shows, look at those in use again in a month, and
/// forget those the sender didn't upload.
#[tracing::instrument(name = "data_cleanup.message_files", skip_all, fields(unused = tracing::field::Empty, kept = tracing::field::Empty, foreign = tracing::field::Empty, erased = tracing::field::Empty, failed = tracing::field::Empty), err)]
pub async fn erase<F: FileOwners + StoredFiles, C: DocumentContents>(
    pool: &PgPool,
    stored: &F,
    contents: &C,
    bounds: &Bounds,
) -> Result<Erased, Report> {
    let checked = check(pool, stored, contents, bounds).await?;
    sqlx::query!(
        "DELETE FROM comms_removed_files WHERE file_id = ANY($1) AND check_at <= $2",
        &checked.foreign,
        bounds.now
    )
    .execute(pool)
    .await?;
    sqlx::query!(
        "UPDATE comms_removed_files SET check_at = $2 + interval '30 days'
         WHERE file_id = ANY($1) AND check_at <= $2",
        &checked.kept,
        bounds.now
    )
    .execute(pool)
    .await?;

    let mut run = Erased::default();
    for (_, file) in checked.unused.iter().take(bounds.limit as usize) {
        if bounds.out_of_time() {
            break;
        }
        match erase_file(pool, stored, *file, bounds).await {
            Ok(erased) => run.erased += u64::from(erased),
            Err(error) => {
                tracing::error!(%file, error = ?error, "a removed file could not be erased");
                run.failed.push(file.to_string());
            }
        }
    }
    let span = tracing::Span::current();
    span.record("unused", checked.unused.len());
    span.record("kept", checked.kept.len());
    span.record("foreign", checked.foreign.len());
    span.record("erased", run.erased);
    span.record("failed", run.failed.len());
    Ok(run)
}

/// The file goes first: its row is the only record of it. `false` when a
/// message took the file up, or let go of it again, since the search.
async fn erase_file<F: StoredFiles>(
    pool: &PgPool,
    stored: &F,
    file: Uuid,
    bounds: &Bounds,
) -> Result<bool, Report> {
    let taken_up = sqlx::query_scalar!(
        r#"SELECT EXISTS (
               SELECT 1 FROM comms_attachments
               WHERE entity_type IN ('static/image', 'static/video', 'static/audio')
                 AND entity_id = $1
           ) OR EXISTS (
               SELECT 1 FROM comms_removed_files WHERE file_id = $2 AND check_at > $3
           ) AS "taken_up!""#,
        file.to_string(),
        file,
        bounds.now
    )
    .fetch_one(pool)
    .await?;
    if taken_up {
        return Ok(false);
    }
    stored.delete(file).await?;
    sqlx::query!("DELETE FROM comms_removed_files WHERE file_id = $1", file)
        .execute(pool)
        .await?;
    Ok(true)
}
