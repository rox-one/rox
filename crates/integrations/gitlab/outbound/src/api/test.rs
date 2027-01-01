use chrono::NaiveDate;
use gitlab_core::models::{GitlabPipeline, GitlabReview};
use serde_json::{Value, json};
use wiremock::matchers::{header, method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

use super::*;

const TOKEN: &str = "glpat-0123456789abcdefghij";

fn host() -> GitlabHost {
    GitlabHost::parse("git.example.org").unwrap()
}

fn token() -> GitlabToken {
    GitlabToken::parse(TOKEN).unwrap()
}

async fn answer(server: &MockServer, verb: &str, at: &str, response: ResponseTemplate) {
    Mock::given(method(verb))
        .and(path(at))
        .and(header(TOKEN_HEADER, TOKEN))
        .respond_with(response)
        .mount(server)
        .await;
}

fn ok(body: Value) -> ResponseTemplate {
    ResponseTemplate::new(200).set_body_json(body)
}

#[tokio::test]
async fn an_account_names_its_user_and_the_tokens_last_day() {
    let server = MockServer::start().await;
    answer(&server, "GET", "/api/v4/user", ok(json!({ "username": "person" }))).await;
    answer(
        &server,
        "GET",
        "/api/v4/personal_access_tokens/self",
        ok(json!({ "scopes": ["read_api"], "expires_at": "2027-12-31" })),
    )
    .await;

    let account = HttpGitlabApi::local(server.uri())
        .account(&host(), &token())
        .await
        .unwrap();

    assert_eq!(account.username, "person");
    assert_eq!(
        account.token_expires_on,
        NaiveDate::from_ymd_opt(2027, 12, 31)
    );
}

#[tokio::test]
async fn a_token_that_cannot_read_projects_is_told_apart() {
    let server = MockServer::start().await;
    answer(&server, "GET", "/api/v4/user", ok(json!({ "username": "person" }))).await;
    answer(
        &server,
        "GET",
        "/api/v4/personal_access_tokens/self",
        ok(json!({ "scopes": ["read_user"], "expires_at": null })),
    )
    .await;

    let refused = HttpGitlabApi::local(server.uri())
        .account(&host(), &token())
        .await;

    assert!(matches!(refused, Err(GitlabError::MissingScope)));
}

#[tokio::test]
async fn an_older_gitlab_connects_without_facts_about_the_token() {
    let server = MockServer::start().await;
    answer(&server, "GET", "/api/v4/user", ok(json!({ "username": "person" }))).await;

    let account = HttpGitlabApi::local(server.uri())
        .account(&host(), &token())
        .await
        .unwrap();

    assert_eq!(account.token_expires_on, None);
}

#[tokio::test]
async fn each_refusal_says_what_a_person_can_do() {
    for (response, expected) in [
        (ResponseTemplate::new(401), "TokenRefused"),
        (ResponseTemplate::new(403), "MissingScope"),
        (ResponseTemplate::new(404), "NotGitlab"),
        (
            ResponseTemplate::new(302).insert_header("location", "http://127.0.0.1/"),
            "NotGitlab",
        ),
        (
            ResponseTemplate::new(200).set_body_string("<html>Welcome</html>"),
            "NotGitlab",
        ),
        (ResponseTemplate::new(503), "Unavailable"),
        (ResponseTemplate::new(429), "RateLimited"),
    ] {
        let server = MockServer::start().await;
        answer(&server, "GET", "/api/v4/user", response).await;

        let error = HttpGitlabApi::local(server.uri())
            .account(&host(), &token())
            .await
            .unwrap_err();

        assert!(format!("{error:?}").contains(expected), "{error:?}");
    }
}

fn node(number: u32, updated_at: &str, changes: Value) -> Value {
    let mut node = json!({
        "id": format!("gid://gitlab/MergeRequest/{number}"),
        "iid": number.to_string(),
        "title": format!("Change {number}"),
        "draft": false,
        "conflicts": false,
        "approved": true,
        "updatedAt": updated_at,
        "webUrl": format!("https://git.example.org/team/app/-/merge_requests/{number}"),
        "targetProject": { "fullPath": "team/app" },
        "headPipeline": null,
        "approvedBy": { "nodes": [] },
        "reviewers": { "nodes": [] },
    });
    for (key, value) in changes.as_object().unwrap() {
        node[key] = value.clone();
    }
    node
}

fn page(nodes: Vec<Value>, more: bool) -> Value {
    json!({ "pageInfo": { "hasNextPage": more }, "nodes": nodes })
}

fn reviewer(username: &str, state: &str) -> Value {
    json!({ "username": username, "mergeRequestInteraction": { "reviewState": state } })
}

#[tokio::test]
async fn merge_requests_come_once_each_newest_first_with_their_standing() {
    let shared = json!({
        "headPipeline": { "status": "FAILED" },
        "reviewers": { "nodes": [reviewer("person", "UNREVIEWED")] },
    });
    let server = MockServer::start().await;
    answer(
        &server,
        "POST",
        "/api/graphql",
        ok(json!({ "data": { "currentUser": {
            "username": "person",
            "reviewing": page(
                vec![
                    node(1, "2027-01-01T10:00:00Z", shared.clone()),
                    node(2, "2027-01-01T12:00:00Z", json!({
                        "headPipeline": { "status": "RUNNING" },
                        "approvedBy": { "nodes": [{ "username": "person" }] },
                        "reviewers": { "nodes": [reviewer("person", "APPROVED")] },
                    })),
                ],
                true,
            ),
            "assigned": page(vec![node(1, "2027-01-01T10:00:00Z", shared)], false),
            "authored": page(
                vec![
                    node(3, "2027-01-01T11:00:00Z", json!({
                        "draft": true,
                        "conflicts": true,
                        "headPipeline": { "status": "SOMETHING_NEW" },
                        "reviewers": { "nodes": [
                            reviewer("other", "REQUESTED_CHANGES"),
                            reviewer("third", "APPROVED"),
                        ] },
                    })),
                    node(4, "2027-01-01T09:00:00Z", json!({ "webUrl": "javascript:alert(1)" })),
                    node(5, "2027-01-01T08:00:00Z", json!({})),
                ],
                false,
            ),
        } } })),
    )
    .await;

    let found = HttpGitlabApi::local(server.uri())
        .merge_requests(&host(), &token())
        .await
        .unwrap();

    assert!(found.has_more);
    let numbers: Vec<_> = found.merge_requests.iter().map(|one| one.number).collect();
    assert_eq!(numbers, [2, 3, 1, 5]);
    let [second, third, first, fifth] = found.merge_requests.as_slice() else {
        panic!("four merge requests");
    };

    assert_eq!(second.review, Some(GitlabReview::Approved));
    assert_eq!(second.pipeline, Some(GitlabPipeline::Running));
    assert!(!second.owned && !second.review_requested);

    assert_eq!(third.review, Some(GitlabReview::ChangesRequested));
    assert_eq!(third.pipeline, None);
    assert!(third.owned && third.draft && third.conflicts);

    assert_eq!(first.review, Some(GitlabReview::ReviewRequired));
    assert_eq!(first.pipeline, Some(GitlabPipeline::Failed));
    assert!(first.owned && first.review_requested);

    // Approved by nobody, where the project requires no approval.
    assert_eq!(fifth.review, None);
}

#[tokio::test]
async fn a_token_graphql_does_not_know_is_refused() {
    let server = MockServer::start().await;
    answer(
        &server,
        "POST",
        "/api/graphql",
        ok(json!({ "data": { "currentUser": null } })),
    )
    .await;

    let refused = HttpGitlabApi::local(server.uri())
        .merge_requests(&host(), &token())
        .await;

    assert!(matches!(refused, Err(GitlabError::TokenRefused)));
}

#[tokio::test]
async fn issues_carry_their_project_due_day_and_whether_more_exist() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/api/v4/issues"))
        .and(query_param("scope", "assigned_to_me"))
        .and(query_param("state", "opened"))
        .respond_with(
            ok(json!([{
                "id": 70,
                "iid": 7,
                "title": "Fix the door",
                "web_url": "https://git.example.org/team/app/-/issues/7",
                "references": { "full": "team/app#7" },
                "due_date": "2027-01-15",
                "updated_at": "2027-01-01T10:00:00.000Z",
            }]))
            .insert_header(NEXT_PAGE_HEADER, "2"),
        )
        .mount(&server)
        .await;

    let found = HttpGitlabApi::local(server.uri())
        .issues(&host(), &token())
        .await
        .unwrap();

    assert!(found.has_more);
    assert_eq!(found.issues[0].project, "team/app");
    assert_eq!(found.issues[0].number, 7);
    assert_eq!(found.issues[0].due_on, NaiveDate::from_ymd_opt(2027, 1, 15));
}

/// The name passes [`GitlabHost`]; only what it resolves to gives it away.
#[tokio::test]
async fn a_name_that_resolves_to_this_machine_is_never_connected_to() {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let resolved = PublicOnly.resolve("localhost".parse().unwrap()).await;
    assert!(resolved.is_err());

    // Under `https_only`, an address without TLS is refused as well.
    let api = HttpGitlabApi::new().unwrap();
    assert!(
        api.client
            .get(format!("http://gitlab.example.org:{port}/"))
            .send()
            .await
            .is_err()
    );
}
