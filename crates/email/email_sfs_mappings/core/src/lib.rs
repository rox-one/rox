//! Which static-file URL an image the email service rehosted now lives at,
//! keyed by where it came from, so each source is uploaded once.
#![deny(missing_docs)]

use chrono::{DateTime, Utc};
use std::collections::{HashMap, HashSet};
use std::future::Future;

/// Reads and records source to static-file URL mappings.
pub trait SfsMappingStore: Send + Sync {
    /// Why a read or write failed.
    type Err: std::error::Error + Send + Sync + 'static;

    /// Where `source` was rehosted, if it was.
    fn fetch_sfs_mapping(
        &self,
        source: &str,
    ) -> impl Future<Output = Result<Option<String>, Self::Err>> + Send;

    /// Where each of `sources` that was rehosted lives, keyed by source.
    fn fetch_sfs_mappings(
        &self,
        sources: &HashSet<String>,
    ) -> impl Future<Output = Result<HashMap<String, String>, Self::Err>> + Send;

    /// Records each source to destination mapping, keeping the first
    /// destination stored for a source. A destination its source doesn't lead
    /// to (another upload won, or the source is too long to index) is recorded
    /// as a [copy](copy_source). Returns how many mappings were new.
    fn insert_sfs_mappings(
        &self,
        mappings: &HashMap<String, String>,
    ) -> impl Future<Output = Result<u64, Self::Err>> + Send;

    /// Records files uploaded for one use only, as [copies](copy_source).
    fn insert_copies(
        &self,
        destinations: &[String],
    ) -> impl Future<Output = Result<(), Self::Err>> + Send;
}

/// What a copy's source starts with. No image URL or avatar key does.
pub const COPY_PREFIX: &str = "copy/";

/// The source that records `destination` as a copy: a stored file no lookup
/// leads to, kept in the table only so that clean-up finds it.
pub fn copy_source(destination: &str) -> String {
    format!("{COPY_PREFIX}{destination}")
}

/// One row of the table.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct StoredMapping {
    /// The image's URL or key, or its [`copy_source`].
    pub source: String,
    /// The stored file's URL.
    pub destination: String,
    /// When the row was written, or when it was [retired](SfsMappingCleanup::retire).
    pub created_at: DateTime<Utc>,
}

impl StoredMapping {
    /// Whether the row only records the file, so no new email can pick it up.
    pub fn is_copy(&self) -> bool {
        self.source.starts_with(COPY_PREFIX)
    }
}

/// Clears mappings whose stored file nothing uses.
///
/// An email that was handed a destination stores it only later, so a file is
/// never deleted straight from a mapping lookups still answer with: it is
/// retired first, and deleted once every such email has been stored.
pub trait SfsMappingCleanup: Send + Sync {
    /// Why a read or write failed.
    type Err: std::error::Error + Send + Sync + 'static;

    /// The next `limit` rows after `after`, in source order.
    fn page(
        &self,
        after: &str,
        limit: u32,
    ) -> impl Future<Output = Result<Vec<StoredMapping>, Self::Err>> + Send;

    /// Turns a mapping into a copy dated now, so no lookup answers with it.
    /// Returns whether it was still there.
    fn retire(
        &self,
        mapping: &StoredMapping,
    ) -> impl Future<Output = Result<bool, Self::Err>> + Send;

    /// Deletes the row of a copy whose file is gone.
    fn forget(&self, copy: &StoredMapping) -> impl Future<Output = Result<(), Self::Err>> + Send;
}
