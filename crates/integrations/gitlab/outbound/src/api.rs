//! GitLab's API over HTTP, at an address its user chose.
//!
//! The address is untrusted: every connection goes to a public IP, decided
//! when it opens, no redirect is followed, and answers are read up to a limit.

mod wire;

#[cfg(test)]
mod test;

use std::collections::BTreeMap;
use std::collections::btree_map::Entry;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use egress_guard::is_blocked_ip;
use gitlab_core::models::{
    GitlabAccount, GitlabError, GitlabHost, GitlabIssues, GitlabMergeRequest, GitlabMergeRequests,
    GitlabToken, SERVICE_NAME,
};
use gitlab_core::ports::GitlabApi;
use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use reqwest::header::HeaderValue;
use reqwest::{Client, RequestBuilder, Response, StatusCode};
use serde::de::DeserializeOwned;
use upstream_error::{UpstreamError, UpstreamFailure};

const TIMEOUT: Duration = Duration::from_secs(15);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
/// Largest answer read. A full page of work is well under a megabyte.
const ANSWER_LIMIT: usize = 4 * 1024 * 1024;
/// How many items each list reads. Three lists of this size stay under
/// GitLab's query complexity limit.
const PAGE_SIZE: u8 = 50;
const TOKEN_HEADER: &str = "PRIVATE-TOKEN";
/// Names the next page; empty on the last one.
const NEXT_PAGE_HEADER: &str = "x-next-page";
/// The scopes that may read projects.
const READING_SCOPES: [&str; 2] = ["read_api", "api"];
const MERGE_REQUESTS_QUERY: &str = include_str!("api/merge_requests.graphql");

/// Reads GitLab as the owner of the token each call brings.
#[derive(Clone)]
pub struct HttpGitlabApi {
    client: Client,
    /// Tests answer from this machine, whatever host is asked.
    #[cfg(test)]
    local: Option<String>,
}

impl HttpGitlabApi {
    /// Fails only when the HTTP client cannot be built.
    pub fn new() -> Result<Self, reqwest::Error> {
        // No proxy: it would resolve the name instead of `PublicOnly`.
        let client = builder()
            .https_only(true)
            .no_proxy()
            .dns_resolver(Arc::new(PublicOnly))
            .build()?;
        Ok(Self {
            client,
            #[cfg(test)]
            local: None,
        })
    }

    #[cfg(test)]
    fn local(origin: String) -> Self {
        Self {
            client: builder().build().unwrap(),
            local: Some(origin),
        }
    }

    fn url(&self, host: &GitlabHost, path: &str) -> String {
        #[cfg(test)]
        if let Some(origin) = &self.local {
            return format!("{origin}{path}");
        }
        format!("{host}{path}")
    }

    fn get(&self, host: &GitlabHost, path: &str) -> RequestBuilder {
        self.client.get(self.url(host, path))
    }

    /// The scopes and the last day of the token. `None` where GitLab does not
    /// tell a token about itself (before 15.5).
    async fn token_facts(
        &self,
        host: &GitlabHost,
        token: &GitlabToken,
    ) -> Result<Option<wire::TokenFacts>, GitlabError> {
        let request = self.get(host, "/api/v4/personal_access_tokens/self");
        match send(request, token).await {
            Ok(response) => read(response).await.map(Some),
            Err(GitlabError::NotGitlab) => Ok(None),
            Err(error) => Err(error),
        }
    }
}

impl GitlabApi for HttpGitlabApi {
    #[tracing::instrument(name = "gitlab.account", skip_all, err)]
    async fn account(
        &self,
        host: &GitlabHost,
        token: &GitlabToken,
    ) -> Result<GitlabAccount, GitlabError> {
        let response = send(self.get(host, "/api/v4/user"), token).await?;
        // A page that is not GitLab's answers 200 to anything.
        let user: wire::User = read(response).await.map_err(|error| match error {
            GitlabError::Upstream(UpstreamError {
                failure: UpstreamFailure::InvalidResponse,
                ..
            }) => GitlabError::NotGitlab,
            other => other,
        })?;

        let facts = self.token_facts(host, token).await?;
        let may_read = facts.as_ref().is_none_or(|facts| {
            facts
                .scopes
                .iter()
                .any(|scope| READING_SCOPES.contains(&scope.as_str()))
        });
        if !may_read {
            return Err(GitlabError::MissingScope);
        }

        Ok(GitlabAccount {
            username: user.username,
            token_expires_on: facts.and_then(|facts| facts.expires_at),
        })
    }

    #[tracing::instrument(name = "gitlab.merge_requests", skip_all, err)]
    async fn merge_requests(
        &self,
        host: &GitlabHost,
        token: &GitlabToken,
    ) -> Result<GitlabMergeRequests, GitlabError> {
        let request = self
            .client
            .post(self.url(host, "/api/graphql"))
            .json(&serde_json::json!({
                "query": MERGE_REQUESTS_QUERY,
                "variables": { "first": PAGE_SIZE },
            }));
        let answer: wire::GraphqlAnswer = read(send(request, token).await?).await?;
        // A query GitLab refuses answers 200 with no data.
        let viewer = answer
            .data
            .ok_or_else(|| upstream(UpstreamFailure::InvalidResponse))?
            .current_user
            .ok_or(GitlabError::TokenRefused)?;

        let has_more = viewer.reviewing.page_info.has_next_page
            || viewer.assigned.page_info.has_next_page
            || viewer.authored.page_info.has_next_page;
        let reviewing = viewer.reviewing.nodes.into_iter().map(|node| (node, false));
        let owned = viewer
            .assigned
            .nodes
            .into_iter()
            .chain(viewer.authored.nodes)
            .map(|node| (node, true));

        // One merge request can be in all three lists: keep it once, and owned
        // when any of them says so.
        let mut found: BTreeMap<String, GitlabMergeRequest> = BTreeMap::new();
        for (node, owned) in reviewing.chain(owned) {
            let Some(merge_request) = node.into_merge_request(&viewer.username, owned) else {
                continue;
            };
            match found.entry(merge_request.id.clone()) {
                Entry::Vacant(entry) => {
                    entry.insert(merge_request);
                }
                Entry::Occupied(mut entry) => entry.get_mut().owned |= owned,
            }
        }

        let mut merge_requests: Vec<_> = found.into_values().collect();
        merge_requests.sort_by_key(|found| std::cmp::Reverse(found.updated_at));
        Ok(GitlabMergeRequests {
            merge_requests,
            has_more,
        })
    }

    #[tracing::instrument(name = "gitlab.issues", skip_all, err)]
    async fn issues(
        &self,
        host: &GitlabHost,
        token: &GitlabToken,
    ) -> Result<GitlabIssues, GitlabError> {
        let request = self.get(host, "/api/v4/issues").query(&[
            ("scope", "assigned_to_me"),
            ("state", "opened"),
            ("order_by", "updated_at"),
            ("sort", "desc"),
            ("per_page", &PAGE_SIZE.to_string()),
        ]);
        let response = send(request, token).await?;
        let has_more = response
            .headers()
            .get(NEXT_PAGE_HEADER)
            .is_some_and(|page| !page.is_empty());
        let issues: Vec<wire::Issue> = read(response).await?;
        Ok(GitlabIssues {
            issues: issues
                .into_iter()
                .filter_map(wire::Issue::into_issue)
                .collect(),
            has_more,
        })
    }
}

fn builder() -> reqwest::ClientBuilder {
    Client::builder()
        .timeout(TIMEOUT)
        .connect_timeout(CONNECT_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("Rox")
}

fn upstream(failure: UpstreamFailure) -> GitlabError {
    GitlabError::Upstream(UpstreamError {
        service: SERVICE_NAME,
        failure,
    })
}

/// Sends the request with the token and sorts out every answer but a success.
///
/// Adds no trace headers: the host is a third party its user named.
async fn send(request: RequestBuilder, token: &GitlabToken) -> Result<Response, GitlabError> {
    let mut secret =
        HeaderValue::from_str(token.expose()).map_err(|_| GitlabError::MalformedToken)?;
    secret.set_sensitive(true);

    let response = request
        .header(TOKEN_HEADER, secret)
        .send()
        .await
        .map_err(|error| upstream(UpstreamFailure::from_transport(&error)))?;

    let status = response.status();
    if let Some(failure) = UpstreamFailure::from_status(status, response.headers()) {
        return Err(upstream(failure));
    }
    match status {
        StatusCode::UNAUTHORIZED => Err(GitlabError::TokenRefused),
        StatusCode::FORBIDDEN => Err(GitlabError::MissingScope),
        status if status.is_success() => Ok(response),
        _ => Err(GitlabError::NotGitlab),
    }
}

/// Reads a JSON answer of at most [`ANSWER_LIMIT`] bytes.
async fn read<T: DeserializeOwned>(mut response: Response) -> Result<T, GitlabError> {
    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| upstream(UpstreamFailure::from_transport(&error)))?
    {
        if body.len() + chunk.len() > ANSWER_LIMIT {
            return Err(upstream(UpstreamFailure::InvalidResponse));
        }
        body.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&body).map_err(|_| upstream(UpstreamFailure::InvalidResponse))
}

/// Resolves names to public addresses only, at the moment of connecting.
struct PublicOnly;

impl Resolve for PublicOnly {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let public: Vec<SocketAddr> = tokio::net::lookup_host((name.as_str(), 0u16))
                .await?
                .filter(|address| !is_blocked_ip(address.ip()))
                .collect();
            if public.is_empty() {
                return Err("the host has no public address".into());
            }
            Ok(Box::new(public.into_iter()) as Addrs)
        })
    }
}
