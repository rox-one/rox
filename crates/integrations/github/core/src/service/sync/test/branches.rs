use super::*;

fn push(branch: &str, created: bool) -> ValidatedGithubWebhookEvent {
    ValidatedGithubWebhookEvent::new(
        "push".to_string(),
        serde_json::json!({
            "ref": format!("refs/heads/{branch}"),
            "created": created,
            "repository": { "name": "my-repo", "owner": { "login": "my-org" } },
            "sender": { "id": 8, "login": "author" },
            "installation": { "id": 12345 }
        }),
    )
}

fn team_task_repo() -> StubSyncRepo {
    let task_id = RoxTaskId::from_uuid(&uuid::Uuid::parse_str(KNOWN_TASK_UUID).unwrap());
    let team_id = uuid::Uuid::parse_str("dddddddd-dddd-dddd-dddd-dddddddddddd").unwrap();
    StubSyncRepo::new().with_team_task_reference("12345", "eng", 123, team_id, task_id)
}

#[tokio::test]
async fn creating_a_branch_starts_the_task_it_is_named_after() {
    let service = make_sync_service_with_repo(team_task_repo());

    service
        .process_webhook_event(&push("rox/eng-123-fix-some-bug", true))
        .await
        .unwrap();

    let started = service.document_service.started_tasks.lock().unwrap();
    assert_eq!(started.as_slice(), [(KNOWN_TASK_UUID.to_string(), None)]);
    assert!(service.document_service.task_status_calls().is_empty());
}

#[tokio::test]
async fn later_pushes_and_other_branches_start_nothing() {
    let service = make_sync_service_with_repo(team_task_repo());

    for event in [
        push("rox/eng-123-fix-some-bug", false),
        push("release", true),
    ] {
        service.process_webhook_event(&event).await.unwrap();
    }

    assert!(
        service
            .document_service
            .started_tasks
            .lock()
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn an_installation_that_only_reads_links_the_task_without_a_comment() {
    let service = make_sync_service_with_repo(team_task_repo());
    *service.client.token_permissions.lock().unwrap() =
        [("pull_requests".to_string(), "read".to_string())].into();
    let event = ValidatedGithubWebhookEvent::new(
        "pull_request".to_string(),
        serde_json::json!({
            "action": "opened",
            "pull_request": {
                "number": 7,
                "title": "some feature",
                "body": "",
                "head": { "ref": "rox/eng-123-fix-some-bug" }
            },
            "repository": { "name": "my-repo", "owner": { "login": "my-org" } },
            "installation": { "id": 12345 }
        }),
    );

    service.process_webhook_event(&event).await.unwrap();

    assert_eq!(service.document_service.task_status_calls().len(), 1);
    assert!(service.client.pr_comments().is_empty());
}

#[tokio::test]
async fn editing_a_closed_pull_request_keeps_the_status_of_its_tasks() {
    for (state, merged, statuses) in [
        ("open", false, vec!["In Review"]),
        ("closed", true, vec![]),
        ("closed", false, vec![]),
    ] {
        let service = make_sync_service_with_repo(team_task_repo());
        let event = ValidatedGithubWebhookEvent::new(
            "pull_request".to_string(),
            serde_json::json!({
                "action": "edited",
                "pull_request": {
                    "number": 7,
                    "title": "some feature",
                    "body": "a footer a bot added",
                    "state": state,
                    "merged": merged,
                    "head": { "ref": "rox/eng-123-fix-some-bug" }
                },
                "repository": { "name": "my-repo", "owner": { "login": "my-org" } },
                "installation": { "id": 12345 }
            }),
        );

        service.process_webhook_event(&event).await.unwrap();

        let calls = service.document_service.task_status_calls();
        let set: Vec<_> = calls.iter().map(|call| call.status.as_str()).collect();
        assert_eq!(set, statuses, "{state}, merged: {merged}");
    }
}
