use super::*;

fn repositories_added(full_names: &[&str]) -> ValidatedGithubWebhookEvent {
    let added: Vec<_> = full_names
        .iter()
        .map(|full_name| serde_json::json!({ "id": 7, "full_name": full_name }))
        .collect();
    ValidatedGithubWebhookEvent::new(
        "installation_repositories".to_string(),
        serde_json::json!({
            "action": "added",
            "installation": { "id": 12345 },
            "repositories_added": added,
            "repositories_removed": [],
            "sender": { "login": "testuser", "id": 1 }
        }),
    )
}

fn pull_request_in(repo: &str) -> EnrichedGithubPullRequest {
    EnrichedGithubPullRequest {
        github_key: format!("my-org/{repo}/pull/42"),
        repo: repo.to_string(),
        ..backfilled_pull_request("Already open")
    }
}

fn linked_service() -> TestGithubSyncService {
    let repo = StubSyncRepo::new().with_installation_sources(
        "12345",
        vec![GithubAppInstallationSource::User(
            "macro|viewer@example.com".to_string(),
        )],
    );
    make_sync_service_with_repo(repo)
}

#[tokio::test]
async fn repositories_added_later_bring_only_their_open_pull_requests() {
    let service = linked_service();
    service
        .client
        .set_open_pull_requests(vec![pull_request_in("added"), pull_request_in("earlier")]);

    service
        .process_webhook_event(&repositories_added(&["my-org/added"]))
        .await
        .unwrap();

    let stored: Vec<_> = service
        .foreign_entity_service
        .foreign_entities()
        .into_iter()
        .map(|entity| entity.foreign_entity_id)
        .collect();
    assert_eq!(stored, ["my-org/added/pull/42"]);
}

#[tokio::test]
async fn an_unlinked_installation_stores_nothing_for_added_repositories() {
    let service = make_sync_service();
    service
        .client
        .set_open_pull_requests(vec![pull_request_in("added")]);

    service
        .process_webhook_event(&repositories_added(&["my-org/added"]))
        .await
        .unwrap();

    assert!(service.client.list_open_pull_requests_calls().is_empty());
    assert!(service.foreign_entity_service.foreign_entities().is_empty());
}

#[tokio::test]
async fn names_github_does_not_use_are_not_asked_for() {
    let service = linked_service();

    service
        .process_webhook_event(&repositories_added(&["my-org", "my-org/a/../b", "/x"]))
        .await
        .unwrap();

    assert!(service.client.list_open_pull_requests_calls().is_empty());
}
