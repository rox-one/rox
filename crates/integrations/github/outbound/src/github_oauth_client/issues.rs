//! Reading issues across repositories through GitHub's issue search.

use super::*;
use github_core::models::{
    GithubIssue, GithubIssueInvolvement, GithubIssueLabel, GithubIssueState,
    GithubIssueStateFilter, SearchGithubIssuesRequest, SearchGithubIssuesResponse,
};

const PAGE_SIZE: u32 = 50;
/// GitHub's search answers with no more than its first 1,000 results.
const REACHABLE_RESULTS: u64 = 1000;

#[derive(serde::Deserialize)]
struct SearchResponse {
    total_count: u64,
    items: Vec<Issue>,
}

#[derive(serde::Deserialize)]
struct Issue {
    number: u64,
    title: String,
    state: GithubIssueState,
    html_url: String,
    /// `https://api.github.com/repos/{owner}/{repo}`
    repository_url: String,
    user: Option<User>,
    #[serde(default)]
    assignees: Vec<User>,
    #[serde(default)]
    labels: Vec<Label>,
    #[serde(default)]
    comments: u64,
    created_at: chrono::DateTime<chrono::Utc>,
    updated_at: chrono::DateTime<chrono::Utc>,
}

#[derive(serde::Deserialize)]
struct User {
    login: String,
}

#[derive(serde::Deserialize)]
struct Label {
    name: Option<String>,
    color: Option<String>,
}

impl Issue {
    fn into_issue(self) -> Option<GithubIssue> {
        let mut parts = self.repository_url.rsplit('/');
        let (repo, owner) = (parts.next()?.to_string(), parts.next()?.to_string());
        Some(GithubIssue {
            owner,
            repo,
            number: self.number,
            title: self.title,
            state: self.state,
            url: self.html_url,
            author_login: self.user.map(|user| user.login),
            assignee_logins: self.assignees.into_iter().map(|user| user.login).collect(),
            labels: self
                .labels
                .into_iter()
                .filter_map(|label| {
                    Some(GithubIssueLabel {
                        name: label.name?,
                        color: label.color,
                    })
                })
                .collect(),
            comments: self.comments,
            created_at: self.created_at,
            updated_at: self.updated_at,
        })
    }
}

/// The search query. Each word of the text is quoted, so what a person types
/// is only ever looked for and never read as an operator or a qualifier.
fn search_query(request: &SearchGithubIssuesRequest) -> String {
    let repositories = request
        .repositories
        .iter()
        .map(|name| format!("repo:{}/{}", name.owner, name.repo))
        .collect::<Vec<_>>()
        .join(" OR ");
    let mut query = format!("({repositories}) is:issue");
    match request.state {
        GithubIssueStateFilter::Open => query.push_str(" is:open"),
        GithubIssueStateFilter::Closed => query.push_str(" is:closed"),
        GithubIssueStateFilter::All => {}
    }
    match request.involvement {
        GithubIssueInvolvement::Any => {}
        GithubIssueInvolvement::Authored => query.push_str(" author:@me"),
        GithubIssueInvolvement::Assigned => query.push_str(" assignee:@me"),
        GithubIssueInvolvement::Involved => query.push_str(" involves:@me"),
    }
    let text = request.text.as_deref().unwrap_or_default();
    for word in text.replace(['"', '\\'], " ").split_whitespace() {
        query.push_str(&format!(" \"{word}\""));
    }
    query
}

impl GithubOauthImpl {
    pub(super) async fn read_issues(
        &self,
        access_token: &str,
        request: &SearchGithubIssuesRequest,
    ) -> Result<SearchGithubIssuesResponse, GithubError> {
        let page = request.page.unwrap_or(1).max(1);
        let mut trace_headers = HeaderMap::new();
        rox_tower_layers::inject_trace_headers(&mut trace_headers);
        let response = self
            .client
            .get(format!("{}/search/issues", self.api_base_url()))
            .query(&[
                ("q", search_query(request).as_str()),
                // Without it GitHub reads parentheses and OR as words.
                ("advanced_search", "true"),
                ("sort", "updated"),
                ("order", "desc"),
                ("per_page", &PAGE_SIZE.to_string()),
                ("page", &page.to_string()),
            ])
            .headers(trace_headers)
            .header("Authorization", format!("Bearer {access_token}"))
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", USER_AGENT)
            .header("X-GitHub-Api-Version", "2022-11-28")
            .timeout(REQUEST_TIMEOUT)
            .send()
            .await
            // The address holds the person's search text; keep it out of logs.
            .map_err(|error| transport_error(error.without_url()))?;

        // GitHub refuses a search only when none of its repositories is
        // visible to the person; otherwise it leaves the hidden ones out.
        if response.status() == StatusCode::UNPROCESSABLE_ENTITY {
            let body = response_text(response).await;
            if body.contains("cannot be searched") {
                return Err(GithubError::RepositoryUnavailable);
            }
            return Err(GithubError::Internal(anyhow::anyhow!(
                "GitHub refused the issue search: {body}"
            )));
        }
        if !response.status().is_success() {
            return Err(unexpected_response(response, "failed to search issues").await);
        }

        let found: SearchResponse = response
            .json()
            .await
            .map_err(|error| transport_error(error.without_url()))?;
        let read = u64::from(page) * u64::from(PAGE_SIZE);
        Ok(SearchGithubIssuesResponse {
            next_page: (!found.items.is_empty() && read < found.total_count.min(REACHABLE_RESULTS))
                .then_some(page + 1),
            total_count: found.total_count,
            issues: found
                .items
                .into_iter()
                .filter_map(Issue::into_issue)
                .collect(),
        })
    }
}
