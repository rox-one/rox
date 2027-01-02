//! Sending one stored file as several requests, for files a proxy in front of
//! storage would refuse as a single body.
//!
//! The server keeps nothing between the steps: the uploader sends back the id
//! it got from `start` and the file's size, and the server works out the rest.

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Bytes in every part but the last. Storage needs at least 5 MiB; a small
/// part keeps what a dropped connection repeats small.
pub const PART_BYTES: u64 = 16 * 1024 * 1024;

/// The largest file taken in parts: what storage takes as a single request.
pub const MAX_PART_UPLOAD_BYTES: u64 = 5 * 1024 * 1024 * 1024;

/// Whether the server takes files in parts at all. Off, its routes answer 404
/// and uploaders send the whole file in one request, as before parts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum PartUploads {
    /// Files go whole, so a proxy's limit on a request body holds.
    #[default]
    Off,
    /// Files too large for one request go in parts.
    On,
}

impl From<bool> for PartUploads {
    fn from(enabled: bool) -> Self {
        if enabled { Self::On } else { Self::Off }
    }
}

/// The uploader's next step.
// utoipa does not apply `rename_all_fields`, so fields name their wire form.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(
    tag = "step",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PartUploadStep {
    /// Begin sending a file of `size` bytes.
    Start {
        /// The file's size in bytes.
        size: u64,
    },
    /// Ask for the link one part is sent to. It is short-lived, so ask right
    /// before sending; asking again gives a new link for the same part.
    Link {
        /// The id `start` answered with.
        #[schema(rename = "uploadId")]
        upload_id: String,
        /// The file's size in bytes.
        size: u64,
        /// The part, counted from 1.
        #[schema(rename = "partNumber")]
        part_number: u32,
    },
    /// Put the parts together once all of them were sent. Repeating it after
    /// a lost answer is safe.
    Complete {
        /// The id `start` answered with.
        #[schema(rename = "uploadId")]
        upload_id: String,
        /// The file's size in bytes.
        size: u64,
    },
    /// Give up and drop the parts sent so far.
    Abort {
        /// The id `start` answered with.
        #[schema(rename = "uploadId")]
        upload_id: String,
    },
}

impl PartUploadStep {
    /// The step's name, for traces.
    pub fn name(&self) -> &'static str {
        match self {
            Self::Start { .. } => "start",
            Self::Link { .. } => "link",
            Self::Complete { .. } => "complete",
            Self::Abort { .. } => "abort",
        }
    }

    /// Whether the step moves the file towards being stored.
    pub fn sends_file(&self) -> bool {
        !matches!(self, Self::Abort { .. })
    }
}

/// What a step answered.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(
    tag = "step",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum PartUploadAnswer {
    /// The upload began.
    Started {
        /// Names the upload in the steps that follow.
        #[schema(rename = "uploadId")]
        upload_id: String,
        /// Bytes in every part but the last.
        #[schema(rename = "partSize")]
        part_size: u64,
        /// How many parts the file has.
        #[schema(rename = "partCount")]
        part_count: u32,
    },
    /// Where to PUT the part's bytes.
    Link {
        /// The short-lived link.
        #[schema(rename = "presignedUrl")]
        presigned_url: String,
    },
    /// The file is stored whole.
    Completed,
    /// The parts are gone.
    Aborted,
}

impl PartUploadAnswer {
    /// Maps the link of a `Link` answer, e.g. to the host clients reach.
    pub fn map_link(self, map: impl FnOnce(&str) -> String) -> Self {
        match self {
            Self::Link { presigned_url } => Self::Link {
                presigned_url: map(&presigned_url),
            },
            other => other,
        }
    }
}

/// Why a step was refused.
#[derive(Debug, thiserror::Error)]
pub enum PartUploadError {
    /// The size or part number can't belong to an upload.
    #[error("{0}")]
    Invalid(&'static str),
    /// Storage knows no such upload: it was aborted or cleaned up.
    #[error("the upload no longer exists")]
    Gone,
    /// The object is stored already, by an upload of its own.
    #[error("the file was already sent")]
    AlreadyStored,
    /// Some parts didn't arrive whole, so the file can't be put together.
    #[error("{0} part(s) have not arrived whole")]
    Incomplete(usize),
    /// Storage failed.
    #[error(transparent)]
    Storage(#[from] anyhow::Error),
}

/// How a file of a given size is cut.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PartPlan {
    size: u64,
}

impl PartPlan {
    /// The cut of a file of `size` bytes.
    pub fn new(size: u64) -> Result<Self, PartUploadError> {
        if size == 0 {
            return Err(PartUploadError::Invalid("an empty file has no parts"));
        }
        if size > MAX_PART_UPLOAD_BYTES {
            return Err(PartUploadError::Invalid("the file is too large"));
        }
        Ok(Self { size })
    }

    /// The whole file's size.
    pub fn size(self) -> u64 {
        self.size
    }

    /// How many parts the file has.
    pub fn part_count(self) -> u32 {
        // At most MAX_PART_UPLOAD_BYTES / PART_BYTES, which is 320.
        self.size.div_ceil(PART_BYTES) as u32
    }

    /// The bytes part `number` must hold, or `None` when there is no such part.
    pub fn part_size(self, number: u32) -> Option<u64> {
        if number == 0 || number > self.part_count() {
            return None;
        }
        let before = u64::from(number - 1) * PART_BYTES;
        Some((self.size - before).min(PART_BYTES))
    }
}

#[cfg(test)]
mod test;
