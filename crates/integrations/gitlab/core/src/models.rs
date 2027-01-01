//! What a GitLab connection is, and the work read through it.

#[cfg(test)]
mod test;

use std::fmt;

use chrono::{DateTime, NaiveDate, Utc};
use egress_guard::is_blocked_host;
use rox_kms::{SealedDirect, SecretString};
use serde::{Deserialize, Serialize};
use upstream_error::UpstreamError;
use url::Url;
use utoipa::ToSchema;

/// The name people know the service by, for upstream failures.
pub const SERVICE_NAME: &str = "GitLab";

/// Shortest and longest token taken. GitLab mints 20 characters or more.
const TOKEN_LENGTH: std::ops::RangeInclusive<usize> = 20..=1024;

/// The GitLab a person uses: `https://gitlab.com`, or their company's own.
///
/// Only the origin of a public `https` address. Its name may still resolve to
/// a private address, which the HTTP adapter refuses when it connects.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(try_from = "String", into = "String")]
#[schema(value_type = String)]
pub struct GitlabHost(String);

impl GitlabHost {
    /// Reads an address the way people paste one: with or without `https://`,
    /// and with any page of that GitLab behind it.
    pub fn parse(supplied: &str) -> Result<Self, GitlabError> {
        let supplied = supplied.trim();
        let address = if supplied.contains("://") {
            supplied.to_owned()
        } else {
            format!("https://{supplied}")
        };
        let url = Url::parse(&address).map_err(|_| GitlabError::InvalidHost)?;
        let public = url.scheme() == "https"
            && url.username().is_empty()
            && url.password().is_none()
            && url.host_str().is_some_and(|host| !is_blocked_host(host));

        if public {
            Ok(Self(url.origin().ascii_serialization()))
        } else {
            Err(GitlabError::InvalidHost)
        }
    }

    /// The origin, without a trailing slash.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl fmt::Display for GitlabHost {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.0)
    }
}

impl TryFrom<String> for GitlabHost {
    type Error = GitlabError;

    fn try_from(stored: String) -> Result<Self, Self::Error> {
        Self::parse(&stored)
    }
}

impl From<GitlabHost> for String {
    fn from(host: GitlabHost) -> Self {
        host.0
    }
}

/// A person's GitLab access token. Redacted in `Debug`, zeroized on drop.
#[derive(Debug)]
pub struct GitlabToken(SecretString);

impl GitlabToken {
    /// Takes a pasted token. Shape only: a self-managed GitLab may use any
    /// prefix, so whether it works is GitLab's answer.
    pub fn parse(supplied: &str) -> Result<Self, GitlabError> {
        let token = supplied.trim();
        let plausible = TOKEN_LENGTH.contains(&token.len())
            && token.chars().all(|character| character.is_ascii_graphic());

        if plausible {
            Ok(Self(SecretString::new(token.to_owned())))
        } else {
            Err(GitlabError::MalformedToken)
        }
    }

    /// The token, for the header that sends it and the cipher that seals it.
    #[must_use]
    pub fn expose(&self) -> &str {
        self.0.expose()
    }
}

/// The account a token belongs to, as its GitLab answered.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct GitlabAccount {
    /// The account's username, without `@`.
    pub username: String,
    /// The last day the token works, when GitLab told.
    pub token_expires_on: Option<NaiveDate>,
}

/// A person's connected GitLab account. Never includes the token.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct GitlabConnection {
    /// The GitLab it is on, such as `https://gitlab.com`.
    pub host: GitlabHost,
    /// The connected account's username, without `@`.
    pub username: String,
    /// The last day the token works, when GitLab told.
    pub token_expires_on: Option<NaiveDate>,
    /// When the token was last replaced.
    pub updated_at: DateTime<Utc>,
}

/// A connection with its sealed token, as storage holds it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct StoredGitlabConnection {
    /// The connected account.
    pub connection: GitlabConnection,
    /// The encrypted token.
    pub token: SealedDirect,
}

/// How a merge request's latest pipeline stands.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum GitlabPipeline {
    /// It is still going, or waits to start.
    Running,
    /// It succeeded.
    Passed,
    /// It failed or was canceled.
    Failed,
}

/// Where a merge request's review stands.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum GitlabReview {
    /// Somebody approved it and no required approval is missing.
    Approved,
    /// A reviewer asked for changes.
    ChangesRequested,
    /// It has reviewers, and their review is not finished.
    ReviewRequired,
}

/// An open merge request the connected account has a part in.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct GitlabMergeRequest {
    /// GitLab's global id.
    pub id: String,
    /// The number people see, unique within the project.
    pub number: u64,
    /// The title.
    pub title: String,
    /// The project's full path, such as `group/project`.
    pub project: String,
    /// The merge request's page.
    pub url: String,
    /// Whether it is a draft.
    pub draft: bool,
    /// Whether it conflicts with its target branch.
    pub conflicts: bool,
    /// Its latest pipeline; `null` when it has none.
    pub pipeline: Option<GitlabPipeline>,
    /// Its review; `null` when nobody was asked and nobody approved.
    pub review: Option<GitlabReview>,
    /// Whether the connected account wrote it or is assigned to it.
    pub owned: bool,
    /// Whether the connected account was asked for a review it has not given.
    pub review_requested: bool,
    /// When it last changed.
    pub updated_at: DateTime<Utc>,
}

/// An open issue assigned to the connected account.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct GitlabIssue {
    /// GitLab's global id.
    pub id: String,
    /// The number people see, unique within the project.
    pub number: u64,
    /// The title.
    pub title: String,
    /// The project's full path, such as `group/project`.
    pub project: String,
    /// The issue's page.
    pub url: String,
    /// The day it is due, when it has one.
    pub due_on: Option<NaiveDate>,
    /// When it last changed.
    pub updated_at: DateTime<Utc>,
}

/// The newest merge requests, last changed first.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct GitlabMergeRequests {
    /// Each merge request once, whatever parts the account has in it.
    pub merge_requests: Vec<GitlabMergeRequest>,
    /// Whether GitLab holds more than these.
    pub has_more: bool,
}

/// The newest issues, last changed first.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct GitlabIssues {
    /// The issues.
    pub issues: Vec<GitlabIssue>,
    /// Whether GitLab holds more than these.
    pub has_more: bool,
}

/// Why a GitLab request failed.
#[derive(Debug, thiserror::Error)]
pub enum GitlabError {
    /// The person has no GitLab account connected.
    #[error("no GitLab account is connected")]
    NotConnected,
    /// The address is not a public `https` address.
    #[error("the address must be a public https:// address")]
    InvalidHost,
    /// The value cannot be an access token.
    #[error("the value does not look like a GitLab access token")]
    MalformedToken,
    /// GitLab does not take the token: mistyped, expired or revoked.
    #[error("GitLab does not accept this access token")]
    TokenRefused,
    /// The token works but may not read projects.
    #[error("the access token needs the read_api scope")]
    MissingScope,
    /// What answers at the address is not GitLab.
    #[error("there is no GitLab at this address")]
    NotGitlab,
    /// GitLab is down, throttling or unreadable.
    #[error(transparent)]
    Upstream(#[from] UpstreamError),
    /// Encryption or storage failed.
    #[error("internal error")]
    Internal(rootcause::Report),
}
