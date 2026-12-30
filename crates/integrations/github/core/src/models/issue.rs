//! GitHub issues read live, as the person asking sees them.

use serde::{Deserialize, Serialize};

/// A repository named by its owner and name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase")]
pub struct GithubRepositoryName {
    /// The account the repository lives under.
    pub owner: String,
    /// The repository's name, without its owner.
    pub repo: String,
}

impl GithubRepositoryName {
    /// Whether both parts use only the characters GitHub allows in them. A
    /// name goes into a search query, where anything else could change what
    /// the query asks for.
    pub fn is_valid(&self) -> bool {
        [&self.owner, &self.repo].into_iter().all(|part| {
            !part.is_empty()
                && part.len() <= 100
                && part
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        })
    }
}

/// Which issues to list by state.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(utoipa::ToSchema))]
#[serde(rename_all = "snake_case")]
pub enum GithubIssueStateFilter {
    /// Open issues.
    #[default]
    Open,
    /// Closed issues.
    Closed,
    /// Both.
    All,
}

/// How the person asking takes part in the issues to list.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(utoipa::ToSchema))]
#[serde(rename_all = "snake_case")]
pub enum GithubIssueInvolvement {
    /// Every issue, whoever takes part.
    #[default]
    Any,
    /// Issues they opened.
    Authored,
    /// Issues assigned to them.
    Assigned,
    /// Issues they opened, are assigned to, are mentioned in or commented on.
    Involved,
}

/// Request body for one page of issues across several repositories.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase")]
pub struct SearchGithubIssuesRequest {
    /// The repositories to read, at most [`SearchGithubIssuesRequest::MAX_REPOSITORIES`].
    pub repositories: Vec<GithubRepositoryName>,
    /// Which issues to list by state; open ones by default.
    #[serde(default)]
    pub state: GithubIssueStateFilter,
    /// How the person asking takes part; every issue by default.
    #[serde(default)]
    pub involvement: GithubIssueInvolvement,
    /// Words an issue's title, body or comments contain.
    #[serde(default)]
    pub text: Option<String>,
    /// The page to read, from 1; the first by default.
    #[serde(default)]
    pub page: Option<u32>,
}

impl SearchGithubIssuesRequest {
    /// The most repositories one request may read.
    pub const MAX_REPOSITORIES: usize = 100;
}

/// Whether an issue is open.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(utoipa::ToSchema))]
#[serde(rename_all = "snake_case")]
pub enum GithubIssueState {
    /// The issue is open.
    Open,
    /// The issue is closed.
    Closed,
}

/// A label on an issue.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase")]
pub struct GithubIssueLabel {
    /// The label's name.
    pub name: String,
    /// The label's color, six hexadecimal digits without `#`.
    pub color: Option<String>,
}

/// One issue.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase")]
pub struct GithubIssue {
    /// The account the repository lives under.
    pub owner: String,
    /// The repository's name.
    pub repo: String,
    /// The issue's number in its repository.
    pub number: u64,
    /// The issue's title.
    pub title: String,
    /// Whether the issue is open.
    pub state: GithubIssueState,
    /// The issue's page on GitHub.
    pub url: String,
    /// The login of who opened it, absent for a deleted account.
    pub author_login: Option<String>,
    /// The logins of who it is assigned to.
    pub assignee_logins: Vec<String>,
    /// The issue's labels.
    pub labels: Vec<GithubIssueLabel>,
    /// How many comments it has.
    pub comments: u64,
    /// When it was opened.
    #[cfg_attr(feature = "schema", schema(value_type = String, format = DateTime))]
    pub created_at: chrono::DateTime<chrono::Utc>,
    /// When it last changed.
    #[cfg_attr(feature = "schema", schema(value_type = String, format = DateTime))]
    pub updated_at: chrono::DateTime<chrono::Utc>,
}

/// One page of issues, the most recently updated first.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase")]
pub struct SearchGithubIssuesResponse {
    /// The page's issues. Repositories the person cannot see add none.
    pub issues: Vec<GithubIssue>,
    /// How many issues match in all.
    pub total_count: u64,
    /// The page to ask for next, absent on the last one.
    pub next_page: Option<u32>,
}
