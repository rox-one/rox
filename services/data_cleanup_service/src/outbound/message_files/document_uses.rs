//! Whether a document still shows a stored file. Documents, whiteboards and
//! descriptions keep their content in the sync service, not in a table.

use std::{collections::HashMap, time::Duration};

use chrono::{DateTime, TimeDelta, Utc};
use futures::{StreamExt as _, stream};
use rootcause::{
    Report, bail,
    prelude::{IntoRootcause as _, ResultExt as _},
};
use sqlx::PgPool;
use sync_service_client::SyncServiceClient;
use uuid::Uuid;

use super::{super::stored_file_uses::drop_named, RemovedFile};
use crate::domain::Bounds;

/// Documents read at once. Each one wakes its room.
const CONCURRENT_READS: usize = 4;
/// How long one document may take.
const READ_TIMEOUT: Duration = Duration::from_secs(30);
/// How much earlier than its message a file may have been put in a document.
const EDIT_SLACK: TimeDelta = TimeDelta::days(1);

/// Reads the current content of collaborative documents.
pub trait DocumentContents: Sync {
    /// The content as text, or `None` when the service has none for this id.
    fn read(&self, id: &str) -> impl Future<Output = Result<Option<String>, Report>> + Send;
}

impl DocumentContents for SyncServiceClient {
    async fn read(&self, id: &str) -> Result<Option<String>, Report> {
        tokio::time::timeout(READ_TIMEOUT, self.find_raw(id))
            .await
            .context("the sync service did not answer in time")?
            .into_rootcause()
    }
}

struct Document {
    id: String,
    /// When it was last edited, if its content may be outside the sync service.
    edited_at: Option<DateTime<Utc>>,
    /// Its content is in the sync service.
    synced: bool,
}

/// Remove every file that a document shows, or may show, from `files`. `false`
/// when the run's time was up first.
#[tracing::instrument(name = "data_cleanup.search_documents", skip_all, fields(candidates = files.len(), documents = tracing::field::Empty, unread = tracing::field::Empty, unused = tracing::field::Empty), err)]
pub(super) async fn drop_shown_in_documents<C: DocumentContents>(
    pool: &PgPool,
    contents: &C,
    bounds: &Bounds,
    files: &mut HashMap<Uuid, RemovedFile>,
) -> Result<bool, Report> {
    if files.is_empty() {
        return Ok(true);
    }
    let documents = documents(pool).await?;
    let span = tracing::Span::current();
    span.record("documents", documents.len());
    let expected = documents.iter().any(|document| document.synced);
    let mut found = false;
    let mut unread = 0_u64;
    let mut reads = stream::iter(documents)
        .map(|document| async move { (contents.read(&document.id).await, document) })
        .buffer_unordered(CONCURRENT_READS);
    while let Some((content, document)) = reads.next().await {
        match content? {
            Some(text) => {
                found = true;
                drop_named(files, &text);
            }
            None => {
                unread += 1;
                // Not opened since its content was a stored object, which this
                // program can't read. It can't show a file sent after its last edit.
                if let Some(edited_at) = document.edited_at {
                    files.retain(|_, file| file.attached_at - EDIT_SLACK > edited_at);
                }
            }
        }
        if files.is_empty() {
            return Ok(true);
        }
        if bounds.out_of_time() {
            return Ok(false);
        }
    }
    if expected && !found {
        bail!("the sync service has none of the documents, nothing was decided");
    }
    span.record("unread", unread);
    span.record("unused", files.len());
    Ok(true)
}

/// Every document that can show a file, those in trash too: they can be restored.
async fn documents(pool: &PgPool) -> Result<Vec<Document>, Report> {
    let mut documents = sqlx::query_as!(
        Document,
        r#"SELECT id, "updatedAt" AT TIME ZONE 'UTC' AS edited_at,
               "contentLocation" IS NOT DISTINCT FROM 'sync_service' AS "synced!"
           FROM "Document"
           WHERE "contentLocation" = 'sync_service' OR "fileType" IN ('md', 'canvas', 'spreadsheet')"#
    )
    .fetch_all(pool)
    .await?;
    let surfaces = sqlx::query_scalar!(r#"SELECT id::text AS "id!" FROM collab_surfaces"#)
        .fetch_all(pool)
        .await?;
    documents.extend(surfaces.into_iter().map(|id| Document {
        id,
        edited_at: None,
        synced: false,
    }));
    Ok(documents)
}
