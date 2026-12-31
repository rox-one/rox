use crate::api::ROX_INTERNAL_USER_ID;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug)]
pub enum DeleteError {
    NotFound(String),
    Other(String),
}

#[derive(Debug, thiserror::Error)]
pub enum PutMetadataError {
    #[error("upload limit exceeded")]
    LimitExceeded,
    #[error(transparent)]
    Other(#[from] anyhow::Error),
}

#[derive(Clone, Copy, Debug)]
pub struct UploadReservationLimits {
    pub storage_bytes: u64,
    pub object_count: u64,
    pub uploads_per_minute: u64,
}

impl std::fmt::Display for DeleteError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            DeleteError::NotFound(msg) => write!(f, "Not found: {}", msg),
            DeleteError::Other(msg) => write!(f, "Error: {}", msg),
        }
    }
}

impl std::error::Error for DeleteError {}
#[derive(Clone, Debug, Serialize, Deserialize)]
/// The model stored in themetadat dynamodb table
pub struct MetadataObject {
    /// file_id (partition key)
    pub file_id: String,
    /// owner_id - uploading user
    pub owner_id: String,
    /// mime type
    pub content_type: String,
    /// is data uploaded to s3
    pub is_uploaded: bool,
    /// Deletion has started, so new upload events must be rejected.
    #[serde(default)]
    pub is_deleting: bool,
    /// date of last get
    #[serde(with = "datetime_format")]
    pub last_accessed: DateTime<Utc>,
    /// any other goofy stuff you crazy kids want
    pub extension_data: Option<Value>,
    /// name of file
    pub file_name: String,
    /// s3 key
    pub s3_key: String,
    /// Exact size the upload was signed for. Legacy rows predate it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reserved_bytes: Option<u64>,
    /// S3 version accepted for this reservation. Repeated event delivery is idempotent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub uploaded_version_id: Option<String>,
}

impl MetadataObject {
    /// Bytes this file takes from its owner's quota. Files of the services
    /// themselves take none: one row for all of them would only slow every
    /// upload down, and no user can reach it.
    pub fn quota_bytes(&self) -> Option<u64> {
        self.reserved_bytes
            .filter(|_| self.owner_id != ROX_INTERNAL_USER_ID)
    }
}

mod datetime_format {
    use chrono::{DateTime, Utc};
    use serde::{self, Deserialize, Deserializer, Serializer};

    pub fn serialize<S>(date: &DateTime<Utc>, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        let s = date.to_rfc3339();
        serializer.serialize_str(&s)
    }

    pub fn deserialize<'de, D>(deserializer: D) -> Result<DateTime<Utc>, D::Error>
    where
        D: Deserializer<'de>,
    {
        let s = String::deserialize(deserializer)?;
        DateTime::parse_from_rfc3339(&s)
            .map(|dt| dt.with_timezone(&Utc))
            .map_err(serde::de::Error::custom)
    }
}
