//! Stored pictures of emails and photos of contacts that nothing uses any
//! more: their mailbox was disconnected, their email deleted, or the contact
//! has another photo.
//!
//! A mapping hands the same file to every new email with that picture, and an
//! email is stored only after it was handed the file. So a run first retires
//! the mapping, and a run at least [`UNUSED_PICTURE_GRACE`] later erases the
//! file, if still nothing uses it.

#[cfg(test)]
mod test;

use std::collections::{HashMap, HashSet};

use chrono::{DateTime, Utc};
use email_sfs_mappings_core::{SfsMappingCleanup, StoredMapping};
use email_sfs_mappings_outbound::PgSfsMappings;
use rootcause::{Report, bail, prelude::IntoRootcause as _};
use sqlx::PgPool;
use static_file_service_client::StaticFileServiceClient;
use uuid::Uuid;

use super::stored_file_uses;
use crate::domain::{Bounds, Candidate, Due, Erased, UNUSED_PICTURE_GRACE};

/// Mappings read at once.
const MAPPING_PAGE: u32 = 5_000;

/// Deletes files from the static file service.
pub trait StoredFiles: Sync {
    /// Delete a file. One already gone is a success.
    fn delete(&self, file: Uuid) -> impl Future<Output = Result<(), Report>> + Send;
}

/// How the static file service reports a file it doesn't have.
const NOT_FOUND: &str = "not found";

impl StoredFiles for StaticFileServiceClient {
    /// Asks through the bulk endpoint, which names each file in its answer. A
    /// plain delete of a missing file is a bare 404, which any wrong address
    /// also gives, and then the only record of the file would be dropped.
    #[tracing::instrument(name = "data_cleanup.delete_file", skip(self), err)]
    async fn delete(&self, file: Uuid) -> Result<(), Report> {
        let id = file.to_string();
        let answer = self
            .bulk_delete_files(vec![id.clone()])
            .await
            .into_rootcause()?;
        match answer.results.iter().find(|result| result.file_id == id) {
            Some(result) if result.success => Ok(()),
            Some(result) if result.error.as_deref() == Some(NOT_FOUND) => Ok(()),
            _ => bail!("the static file service did not delete the file"),
        }
    }
}

/// What the mapping table says about one stored file.
#[derive(Clone, Copy)]
struct StoredPicture {
    /// The newest of its rows.
    since: DateTime<Utc>,
    /// A new email can still be handed this file.
    shared: bool,
}

/// The stored files nothing uses.
struct Unused {
    files: HashMap<Uuid, StoredPicture>,
    /// Rows whose destination names no file, so whether it is used is unknown.
    unreadable: u64,
}

/// The file a destination URL ends in.
fn file_of(mapping: &StoredMapping) -> Option<Uuid> {
    stored_file_uses::file_ids(&mapping.destination).last()
}

/// Every row of the mapping table, a page at a time.
async fn each_mapping(
    mappings: &PgSfsMappings,
    mut visit: impl FnMut(StoredMapping),
) -> Result<(), Report> {
    let mut after = String::new();
    loop {
        let page = mappings.page(&after, MAPPING_PAGE).await?;
        let Some(last) = page.last() else {
            return Ok(());
        };
        after.clone_from(&last.source);
        page.into_iter().for_each(&mut visit);
    }
}

async fn unused(pool: &PgPool, bounds: &Bounds) -> Result<Unused, Report> {
    let mut files: HashMap<Uuid, StoredPicture> = HashMap::new();
    let mut unreadable = 0;
    each_mapping(&PgSfsMappings::new(pool.clone()), |mapping| {
        let Some(file) = file_of(&mapping) else {
            unreadable += 1;
            return;
        };
        let shared = !mapping.is_copy();
        files
            .entry(file)
            .and_modify(|picture| {
                picture.since = picture.since.max(mapping.created_at);
                picture.shared |= shared;
            })
            .or_insert(StoredPicture {
                since: mapping.created_at,
                shared,
            });
    })
    .await?;
    let cutoff = bounds.now - UNUSED_PICTURE_GRACE;
    files.retain(|_, picture| picture.since < cutoff);
    if !stored_file_uses::drop_used(pool, bounds, &mut files).await? {
        // A file not looked for everywhere may be in use.
        bail!("the time ran out before every email was searched, nothing was decided");
    }
    Ok(Unused { files, unreadable })
}

/// The `limit` oldest of `files`.
fn oldest(files: &HashMap<Uuid, StoredPicture>, limit: u32) -> Vec<(DateTime<Utc>, Uuid)> {
    let mut oldest: Vec<_> = files
        .iter()
        .map(|(file, picture)| (picture.since, *file))
        .collect();
    oldest.sort_unstable();
    oldest.truncate(limit as usize);
    oldest
}

/// The stored pictures that may be retired or erased now.
pub async fn due(pool: &PgPool, bounds: &Bounds) -> Result<Due, Report> {
    let unused = unused(pool, bounds).await?;
    Ok(Due {
        count: unused.files.len() as u64,
        held: unused.unreadable,
        oldest: oldest(&unused.files, bounds.list)
            .into_iter()
            .map(|(since, file)| Candidate {
                id: file.to_string(),
                since: Some(since),
            })
            .collect(),
    })
}

/// Erase the oldest unused files that no new email can be handed, and retire
/// the mappings of the others.
#[tracing::instrument(name = "data_cleanup.email_pictures", skip_all, fields(unused = tracing::field::Empty, erased = tracing::field::Empty, retired = tracing::field::Empty, failed = tracing::field::Empty), err)]
pub async fn erase<F: StoredFiles>(
    pool: &PgPool,
    stored: &F,
    bounds: &Bounds,
) -> Result<Erased, Report> {
    let unused = unused(pool, bounds).await?;
    let mappings = PgSfsMappings::new(pool.clone());
    let batch = oldest(&unused.files, bounds.limit);
    let chosen: HashSet<Uuid> = batch.iter().map(|(_, file)| *file).collect();
    let mut rows: HashMap<Uuid, Vec<StoredMapping>> = HashMap::new();
    each_mapping(&mappings, |mapping| {
        if let Some(file) = file_of(&mapping).filter(|file| chosen.contains(file)) {
            rows.entry(file).or_default().push(mapping);
        }
    })
    .await?;

    let cutoff = bounds.now - UNUSED_PICTURE_GRACE;
    let mut run = Erased::default();
    for (_, file) in batch {
        if bounds.out_of_time() {
            break;
        }
        // A row that went or was written since the first look: decide in a later run.
        let rows = rows.remove(&file).unwrap_or_default();
        if rows.is_empty() || rows.iter().any(|row| row.created_at >= cutoff) {
            continue;
        }
        let shared = unused.files.get(&file).is_none_or(|picture| picture.shared);
        let outcome = if shared || rows.iter().any(|row| !row.is_copy()) {
            retire(&mappings, &rows).await.map(|()| run.queued += 1)
        } else {
            erase_file(&mappings, stored, file, &rows)
                .await
                .map(|()| run.erased += 1)
        };
        if let Err(error) = outcome {
            tracing::error!(%file, error = ?error, "a stored picture could not be erased");
            run.failed.push(file.to_string());
        }
    }
    let span = tracing::Span::current();
    span.record("unused", unused.files.len());
    span.record("erased", run.erased);
    span.record("retired", run.queued);
    span.record("failed", run.failed.len());
    Ok(run)
}

async fn retire(mappings: &PgSfsMappings, rows: &[StoredMapping]) -> Result<(), Report> {
    for row in rows.iter().filter(|row| !row.is_copy()) {
        mappings.retire(row).await?;
    }
    Ok(())
}

/// The file goes first: its row is the only record of it.
async fn erase_file<F: StoredFiles>(
    mappings: &PgSfsMappings,
    stored: &F,
    file: Uuid,
    rows: &[StoredMapping],
) -> Result<(), Report> {
    stored.delete(file).await?;
    for row in rows {
        mappings.forget(row).await?;
    }
    Ok(())
}
