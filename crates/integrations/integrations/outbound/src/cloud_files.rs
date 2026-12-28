//! Read-only HTTP transport for personal cloud-file providers.
//!
//! The connection source must authenticate the user, check its ownership and
//! decrypt the grant before calling this transport. It never keeps credentials
//! or follows redirects; in particular a download URL never receives OAuth
//! credentials. It does not register catalog entries or establish connections.

use crate::guarded_http::{AddressPolicy, check_url, client_builder};
use futures::StreamExt;
use reqwest::{Client, Method, RequestBuilder, Response, StatusCode};
use serde::Deserialize;
use std::time::Duration;
use url::Url;

#[cfg(test)]
mod test;

const YANDEX_ORIGIN: &str = "https://cloud-api.yandex.net";
const MAIL_ORIGIN: &str = "https://webdav.cloud.mail.ru";
const METADATA_LIMIT: u64 = 2 * 1024 * 1024;
const FILE_LIMIT: u64 = 50 * 1024 * 1024;
const PAGE_SIZE: u16 = 100;
const PROPERTIES: &str = r#"<?xml version="1.0" encoding="utf-8"?><propfind xmlns="DAV:"><prop><displayname/><resourcetype/><getcontentlength/><getcontenttype/><getlastmodified/><getetag/></prop></propfind>"#;

/// A read operation failed. Errors deliberately do not include request URLs,
/// credentials, response bodies, or file names.
#[derive(Debug, thiserror::Error)]
pub enum CloudFileError {
    /// A path must be an absolute path within the connected disk.
    #[error("invalid cloud file path")]
    InvalidPath,
    /// The provider's authorization header could not be constructed.
    #[error("invalid cloud file credential")]
    InvalidCredential,
    /// The upstream response was not a success.
    #[error("cloud file provider returned HTTP {0}")]
    Status(StatusCode),
    /// The upstream request or response stream failed.
    #[error("cloud file transport failed")]
    Transport,
    /// The provider returned an unsupported download link.
    #[error("invalid cloud file download link")]
    InvalidDownloadLink,
    /// The bounded response would exceed the allowed size.
    #[error("cloud file response exceeds its size limit")]
    TooLarge,
}

/// A reusable client for the two fixed upstream services.
#[derive(Clone)]
pub struct CloudFiles {
    http: Client,
}

impl CloudFiles {
    /// Build a public-address-only client with no system proxies or redirects.
    pub fn new() -> Result<Self, CloudFileError> {
        let http = client_builder(AddressPolicy::PublicOnly)
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(60))
            .build()
            .map_err(|_| CloudFileError::Transport)?;
        Ok(Self { http })
    }

    /// Read a page of Yandex Disk metadata as JSON. The caller supplies the
    /// decrypted access token for this user's connection, not a global token.
    pub async fn yandex_list(
        &self,
        token: &str,
        path: &str,
        offset: u64,
    ) -> Result<Vec<u8>, CloudFileError> {
        let mut url = yandex_url(path, false)?;
        url.query_pairs_mut()
            .append_pair("limit", &PAGE_SIZE.to_string())
            .append_pair("offset", &offset.to_string());
        read(self.yandex_request(url, token)?, METADATA_LIMIT).await
    }

    /// Read a file through Yandex's signed download URL, without forwarding
    /// the access token to the download host.
    pub async fn yandex_download(
        &self,
        token: &str,
        path: &str,
        limit: u64,
    ) -> Result<Vec<u8>, CloudFileError> {
        let metadata = read(
            self.yandex_request(yandex_url(path, true)?, token)?,
            METADATA_LIMIT,
        )
        .await?;
        let link: DownloadLink =
            serde_json::from_slice(&metadata).map_err(|_| CloudFileError::InvalidDownloadLink)?;
        let url = link.url()?;
        read(self.http.get(url), limit.min(FILE_LIMIT)).await
    }

    /// Read only the immediate children of a Mail.ru Cloud directory
    /// (WebDAV multistatus XML). Never request an infinite depth.
    /// Use the account's application password, not its primary password.
    pub async fn mail_list(
        &self,
        username: &str,
        password: &str,
        path: &str,
    ) -> Result<Vec<u8>, CloudFileError> {
        read(
            self.mail_list_request(username, password, path)?,
            METADATA_LIMIT,
        )
        .await
    }

    /// Read a file from Mail.ru Cloud without following redirects.
    pub async fn mail_download(
        &self,
        username: &str,
        password: &str,
        path: &str,
        limit: u64,
    ) -> Result<Vec<u8>, CloudFileError> {
        let request = self.mail_request(Method::GET, username, password, path)?;
        read(request, limit.min(FILE_LIMIT)).await
    }

    fn yandex_request(&self, url: Url, token: &str) -> Result<RequestBuilder, CloudFileError> {
        if token.is_empty() || token.chars().any(|c| c.is_whitespace() || c.is_control()) {
            return Err(CloudFileError::InvalidCredential);
        }
        if url.origin()
            != Url::parse(YANDEX_ORIGIN)
                .map_err(|_| CloudFileError::Transport)?
                .origin()
        {
            return Err(CloudFileError::InvalidPath);
        }
        let mut value = reqwest::header::HeaderValue::from_str(&format!("OAuth {token}"))
            .map_err(|_| CloudFileError::InvalidCredential)?;
        value.set_sensitive(true);
        Ok(self
            .http
            .get(url)
            .header(reqwest::header::AUTHORIZATION, value))
    }

    fn mail_list_request(
        &self,
        username: &str,
        password: &str,
        path: &str,
    ) -> Result<RequestBuilder, CloudFileError> {
        let method = Method::from_bytes(b"PROPFIND").map_err(|_| CloudFileError::Transport)?;
        Ok(self
            .mail_request(method, username, password, path)?
            .header("Depth", "1")
            .header(
                reqwest::header::CONTENT_TYPE,
                "application/xml; charset=utf-8",
            )
            .body(PROPERTIES))
    }

    fn mail_request(
        &self,
        method: Method,
        username: &str,
        password: &str,
        path: &str,
    ) -> Result<RequestBuilder, CloudFileError> {
        if username.is_empty()
            || username.contains(':')
            || username.chars().any(char::is_control)
            || password.is_empty()
            || password.chars().any(char::is_control)
        {
            return Err(CloudFileError::InvalidCredential);
        }
        Ok(self
            .http
            .request(method, mail_url(path)?)
            .basic_auth(username, Some(password)))
    }
}

/// Validate a decoded path, not a URL or pre-encoded path. Both vendors see
/// only the resulting path/query encoding and can never change the origin.
fn segments(path: &str) -> Result<Vec<&str>, CloudFileError> {
    let relative = path.strip_prefix('/').ok_or(CloudFileError::InvalidPath)?;
    if relative.is_empty() {
        return Ok(Vec::new());
    }
    let parts: Vec<_> = relative.split('/').collect();
    if parts.iter().any(|part| {
        part.is_empty()
            || matches!(*part, "." | "..")
            || part.contains('\\')
            || part.chars().any(char::is_control)
    }) {
        return Err(CloudFileError::InvalidPath);
    }
    Ok(parts)
}

fn yandex_url(path: &str, download: bool) -> Result<Url, CloudFileError> {
    segments(path)?;
    let endpoint = if download {
        "/v1/disk/resources/download"
    } else {
        "/v1/disk/resources"
    };
    let mut url =
        Url::parse(&format!("{YANDEX_ORIGIN}{endpoint}")).map_err(|_| CloudFileError::Transport)?;
    url.query_pairs_mut()
        .append_pair("path", &format!("disk:{path}"));
    Ok(url)
}

fn mail_url(path: &str) -> Result<Url, CloudFileError> {
    let parts = segments(path)?;
    let mut url = Url::parse(MAIL_ORIGIN).map_err(|_| CloudFileError::Transport)?;
    url.path_segments_mut()
        .map_err(|_| CloudFileError::Transport)?
        .clear()
        .extend(parts);
    Ok(url)
}

#[derive(Deserialize)]
struct DownloadLink {
    href: String,
    method: String,
    templated: bool,
}

impl DownloadLink {
    fn url(self) -> Result<Url, CloudFileError> {
        let url = Url::parse(&self.href).map_err(|_| CloudFileError::InvalidDownloadLink)?;
        let disk_host = url.host_str().is_some_and(|host| {
            host.ends_with(".disk.yandex.ru") || host.ends_with(".disk.yandex.net")
        });
        if self.method != "GET"
            || self.templated
            || url.scheme() != "https"
            || !disk_host
            || !url.username().is_empty()
            || url.password().is_some()
            || url.port().is_some()
            || url.fragment().is_some()
        {
            return Err(CloudFileError::InvalidDownloadLink);
        }
        check_url(AddressPolicy::PublicOnly, &url)
            .map_err(|_| CloudFileError::InvalidDownloadLink)?;
        Ok(url)
    }
}

async fn read(request: RequestBuilder, limit: u64) -> Result<Vec<u8>, CloudFileError> {
    let response = request
        .send()
        .await
        .map_err(|_| CloudFileError::Transport)?;
    bounded(response, limit).await
}

async fn bounded(response: Response, limit: u64) -> Result<Vec<u8>, CloudFileError> {
    let status = response.status();
    if !status.is_success() {
        return Err(CloudFileError::Status(status));
    }
    if response
        .content_length()
        .is_some_and(|length| length > limit)
    {
        return Err(CloudFileError::TooLarge);
    }
    let mut body = Vec::new();
    let mut chunks = response.bytes_stream();
    while let Some(chunk) = chunks.next().await {
        let chunk = chunk.map_err(|_| CloudFileError::Transport)?;
        if (body.len() as u64).saturating_add(chunk.len() as u64) > limit {
            return Err(CloudFileError::TooLarge);
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}
