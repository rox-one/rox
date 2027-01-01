//! GitLab's answers, and what they mean.
//!
//! Statuses arrive as text, because each GitLab version adds its own: one not
//! known here must not lose the whole list.

use chrono::{DateTime, NaiveDate, Utc};
use gitlab_core::models::{GitlabIssue, GitlabMergeRequest, GitlabPipeline, GitlabReview};
use serde::Deserialize;
use url::Url;

#[derive(Deserialize)]
pub(super) struct User {
    pub(super) username: String,
}

/// What a token says about itself.
#[derive(Deserialize)]
pub(super) struct TokenFacts {
    pub(super) scopes: Vec<String>,
    pub(super) expires_at: Option<NaiveDate>,
}

#[derive(Deserialize)]
pub(super) struct GraphqlAnswer {
    pub(super) data: Option<ViewerData>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ViewerData {
    pub(super) current_user: Option<Viewer>,
}

#[derive(Deserialize)]
pub(super) struct Viewer {
    pub(super) username: String,
    pub(super) reviewing: MergeRequestPage,
    pub(super) assigned: MergeRequestPage,
    pub(super) authored: MergeRequestPage,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct MergeRequestPage {
    pub(super) page_info: PageInfo,
    pub(super) nodes: Vec<MergeRequestNode>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct PageInfo {
    pub(super) has_next_page: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct MergeRequestNode {
    id: String,
    iid: String,
    title: String,
    draft: bool,
    conflicts: bool,
    approved: bool,
    updated_at: DateTime<Utc>,
    web_url: Option<String>,
    target_project: Project,
    head_pipeline: Option<Pipeline>,
    approved_by: Option<Nodes<Person>>,
    reviewers: Option<Nodes<Reviewer>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Project {
    full_path: String,
}

#[derive(Deserialize)]
struct Pipeline {
    status: String,
}

#[derive(Deserialize)]
struct Nodes<T> {
    nodes: Vec<T>,
}

#[derive(Deserialize)]
struct Person {}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Reviewer {
    username: String,
    merge_request_interaction: Option<Interaction>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Interaction {
    review_state: Option<String>,
}

impl Reviewer {
    fn state(&self) -> Option<&str> {
        self.merge_request_interaction
            .as_ref()?
            .review_state
            .as_deref()
    }

    /// Whether the author waits for this reviewer. A review that was asked for
    /// again goes back to one of these states.
    fn owes_review(&self) -> bool {
        matches!(
            self.state(),
            None | Some("UNREVIEWED" | "REVIEW_STARTED" | "UNAPPROVED")
        )
    }
}

impl MergeRequestNode {
    /// `None` when the answer has no usable number or page.
    pub(super) fn into_merge_request(
        self,
        viewer: &str,
        owned: bool,
    ) -> Option<GitlabMergeRequest> {
        let reviewers = self.reviewers.map(|found| found.nodes).unwrap_or_default();
        // `approved` alone is also true where no approval is required.
        let approved = self.approved && self.approved_by.is_some_and(|by| !by.nodes.is_empty());
        let changes_requested = reviewers
            .iter()
            .any(|reviewer| reviewer.state() == Some("REQUESTED_CHANGES"));
        let review = if changes_requested {
            Some(GitlabReview::ChangesRequested)
        } else if approved {
            Some(GitlabReview::Approved)
        } else if reviewers.is_empty() {
            None
        } else {
            Some(GitlabReview::ReviewRequired)
        };

        Some(GitlabMergeRequest {
            id: self.id,
            number: self.iid.parse().ok()?,
            title: self.title,
            project: self.target_project.full_path,
            url: web_page(self.web_url?)?,
            draft: self.draft,
            conflicts: self.conflicts,
            pipeline: self
                .head_pipeline
                .and_then(|pipeline| pipeline_state(&pipeline.status)),
            review,
            owned,
            review_requested: reviewers
                .iter()
                .any(|reviewer| reviewer.username == viewer && reviewer.owes_review()),
            updated_at: self.updated_at,
        })
    }
}

fn pipeline_state(status: &str) -> Option<GitlabPipeline> {
    match status {
        "CREATED" | "WAITING_FOR_RESOURCE" | "PREPARING" | "WAITING_FOR_CALLBACK" | "PENDING"
        | "RUNNING" | "SCHEDULED" | "CANCELING" => Some(GitlabPipeline::Running),
        "SUCCESS" => Some(GitlabPipeline::Passed),
        "FAILED" | "CANCELED" => Some(GitlabPipeline::Failed),
        // Skipped, or waiting for a person to press a job: neither verdict.
        _ => None,
    }
}

/// An issue as the REST API lists it.
#[derive(Deserialize)]
pub(super) struct Issue {
    id: u64,
    iid: u64,
    title: String,
    web_url: String,
    references: References,
    due_date: Option<NaiveDate>,
    updated_at: DateTime<Utc>,
}

#[derive(Deserialize)]
struct References {
    /// `group/project#7`.
    full: String,
}

impl Issue {
    /// `None` when the answer has no usable page.
    pub(super) fn into_issue(self) -> Option<GitlabIssue> {
        let number = format!("#{}", self.iid);
        let project = self.references.full.trim_end_matches(number.as_str());
        Some(GitlabIssue {
            id: format!("gid://gitlab/Issue/{}", self.id),
            number: self.iid,
            title: self.title,
            project: project.to_owned(),
            url: web_page(self.web_url)?,
            due_on: self.due_date,
            updated_at: self.updated_at,
        })
    }
}

/// Keeps an address a person can be sent to. The host is one somebody typed,
/// so its answer may hold any scheme.
fn web_page(address: String) -> Option<String> {
    let url = Url::parse(&address).ok()?;
    matches!(url.scheme(), "https" | "http").then_some(address)
}
