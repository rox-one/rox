//! Which addresses are files uploaded to Rox.

#[cfg(test)]
mod test;

use crate::{ServiceUrlVarErr, StaticFilePublicUrl, StaticFileServiceUrl, Url, UrlParseError};
use thiserror::Error;

/// The path uploaded files are served under.
const FILE_PATH: &str = "/file/";

/// The addresses of the static file hosts could not be read.
#[derive(Debug, Error)]
pub enum StaticFileHostsErr {
    /// An override environment variable is unreadable.
    #[error(transparent)]
    Var(#[from] ServiceUrlVarErr),
    /// A host is not a URL.
    #[error("a static file host is not a URL: {0}")]
    Url(#[from] UrlParseError),
}

/// The hosts that serve files uploaded to Rox.
#[derive(Debug, Clone)]
pub struct StaticFileHosts(Vec<Url>);

impl StaticFileHosts {
    /// The hosts of this environment: the address browsers use and the one
    /// services use.
    pub fn for_environment() -> Result<Self, StaticFileHostsErr> {
        Ok(Self::new(vec![
            Url::parse(&StaticFilePublicUrl::new()?.to_string())?,
            Url::parse(&StaticFileServiceUrl::new()?.to_string())?,
        ]))
    }

    /// Exactly `hosts`.
    pub fn new(hosts: Vec<Url>) -> Self {
        Self(hosts)
    }

    /// Whether `address` is an uploaded file on one of these hosts. Parsing
    /// has resolved its `..` segments, so its path is compared as it is
    /// requested.
    pub fn serve(&self, address: &Url) -> bool {
        self.0.iter().any(|host| {
            let files = format!("{}{FILE_PATH}", host.path().trim_end_matches('/'));
            address.origin() == host.origin()
                && address.username().is_empty()
                && address
                    .path()
                    .strip_prefix(&files)
                    .is_some_and(|id| !id.is_empty() && !id.contains('/'))
        })
    }
}
