//! Read-only Figma REST transport. The caller must enforce connection owner
//! and resource access, decrypt the owner-bound OAuth grant, and audit the
//! operation before invoking this client. No grant storage or MCP support.
use crate::guarded_http::{AddressPolicy, client_builder};
use futures::StreamExt;
use reqwest::{Client, RequestBuilder, Response, StatusCode};
use serde::Deserialize;
use std::time::Duration;
use url::Url;

const ORIGIN: &str = "https://api.figma.com";
const MAX_METADATA: u64 = 1024 * 1024;

#[cfg(test)]
mod test;

/// A failed Figma file metadata read. No response bodies, URLs, file
/// names or credentials are included in errors.
#[derive(Debug, thiserror::Error)]
pub enum FigmaError {
    /// An opaque file key was not a supported path segment.
    #[error("invalid Figma file key")]
    InvalidFileKey,
    /// The OAuth access token was missing or malformed.
    #[error("invalid Figma credential")]
    InvalidCredential,
    /// Upstream refused or otherwise failed the request.
    #[error("Figma returned HTTP {0}")]
    Status(StatusCode),
    /// The provider rate-limited the request; retry only after its delay.
    #[error("Figma rate limited the request")]
    RateLimited {
        /// Retry-After expressed in seconds, when supplied as a number.
        retry_after_secs: Option<u64>,
    },
    /// The request or response stream failed.
    #[error("Figma transport failed")]
    Transport,
    /// The metadata response exceeded the size limit.
    #[error("Figma metadata response too large")]
    TooLarge,
    /// The response was not a valid metadata result.
    #[error("invalid Figma metadata response")]
    InvalidResponse,
}

/// The minimum file descriptor useful for identifying a selected design.
/// Deliberately excludes creator, collaborators, thumbnails and document body.
#[derive(Deserialize, PartialEq, Eq)]
pub struct FileMetadata {
    /// Display name of the file.
    pub name: String,
    /// Current file version identifier.
    pub version: String,
    /// The editor type reported by Figma (kept open for newer editors).
    #[serde(rename = "editorType")]
    pub editor_type: String,
}

#[derive(Deserialize)]
struct MetadataResponse {
    file: FileMetadata,
}

/// Fixed-origin Figma file metadata client.
#[derive(Clone)]
pub struct FigmaFiles {
    http: Client,
}

impl FigmaFiles {
    /// Build a public-address-only HTTP client, without redirects or proxies.
    pub fn new() -> Result<Self, FigmaError> {
        let http = client_builder(AddressPolicy::PublicOnly)
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(30))
            .build()
            .map_err(|_| FigmaError::Transport)?;
        Ok(Self { http })
    }

    /// Read one explicitly selected file's metadata, using that user's OAuth
    /// token with the file_metadata:read scope. There is no account-wide scan.
    pub async fn metadata(&self, token: &str, key: &str) -> Result<FileMetadata, FigmaError> {
        let response = self
            .metadata_request(token, key)?
            .send()
            .await
            .map_err(|_| FigmaError::Transport)?;
        metadata_response(response, MAX_METADATA).await
    }

    fn metadata_request(&self, token: &str, key: &str) -> Result<RequestBuilder, FigmaError> {
        if token.is_empty() || token.chars().any(|c| c.is_whitespace() || c.is_control()) {
            return Err(FigmaError::InvalidCredential);
        }
        let mut auth = reqwest::header::HeaderValue::from_str(&format!("Bearer {token}"))
            .map_err(|_| FigmaError::InvalidCredential)?;
        auth.set_sensitive(true);
        Ok(self
            .http
            .get(metadata_url(key)?)
            .header(reqwest::header::AUTHORIZATION, auth)
            .header(reqwest::header::ACCEPT, "application/json"))
    }
}

fn metadata_url(key: &str) -> Result<Url, FigmaError> {
    // Conservative opaque-key grammar: refuse URLs and encoded path fragments.
    // Typical Figma file and branch keys are ASCII alphanumeric.
    if key.is_empty()
        || key.len() > 128
        || !key
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-'))
    {
        return Err(FigmaError::InvalidFileKey);
    }
    let mut url = Url::parse(ORIGIN).map_err(|_| FigmaError::Transport)?;
    url.path_segments_mut()
        .map_err(|_| FigmaError::Transport)?
        .extend(["v1", "files", key, "meta"]);
    Ok(url)
}

async fn metadata_response(response: Response, limit: u64) -> Result<FileMetadata, FigmaError> {
    let status = response.status();
    if status == StatusCode::TOO_MANY_REQUESTS {
        let retry_after_secs = response
            .headers()
            .get(reqwest::header::RETRY_AFTER)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.parse().ok());
        return Err(FigmaError::RateLimited { retry_after_secs });
    }
    if !status.is_success() {
        return Err(FigmaError::Status(status));
    }
    if response.content_length().is_some_and(|n| n > limit) {
        return Err(FigmaError::TooLarge);
    }
    let mut body = Vec::new();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|_| FigmaError::Transport)?;
        if (body.len() as u64).saturating_add(chunk.len() as u64) > limit {
            return Err(FigmaError::TooLarge);
        }
        body.extend_from_slice(&chunk);
    }
    let result: MetadataResponse =
        serde_json::from_slice(&body).map_err(|_| FigmaError::InvalidResponse)?;
    Ok(result.file)
}
