use super::*;
use crate::testing::seed_session;
use agent_changes_core::model::{Changeset, ChangesetId, ChangesetRange, ChangesetSource, GitRef};
use agent_changes_outbound::postgres::PgChangesetRepo;
use chrono::Utc;
use rox_db_migrator::ROX_DB_MIGRATIONS;

fn facts(pool: &PgPool) -> PgSessionFacts<PgChangesetRepo> {
    PgSessionFacts::new(pool.clone(), PgChangesetRepo::new(pool.clone()))
}

async fn insert_action(pool: &PgPool, session: AgentSessionId, action: &str, invocation: Uuid) {
    sqlx::query!(
        r#"
        WITH correlation AS (
            INSERT INTO agent_correlations (id, agent_session_id) VALUES ($2, $3)
            ON CONFLICT (id) DO NOTHING
        )
        INSERT INTO activity_events
            (id, actor_id, subject_id, action, entity_type, entity_id, occurred_at,
             agent_correlation_id, agent_verb, agent_session_id, action_payload)
        VALUES ($1, 'bot|a', 'bot|a', $4, 'document', 'doc', now(), $2, 'documents.update', $3,
                '{"text": "private words"}')
        "#,
        rox_uuid::generate_uuid_v7(),
        invocation,
        session.as_uuid(),
        action,
    )
    .execute(pool)
    .await
    .expect("insert activity event");
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn setup_holds_a_hash_and_not_the_instructions(pool: PgPool) {
    let session = seed_session(&pool).await;
    let before = facts(&pool).setup(session).await.unwrap().unwrap();
    assert_eq!(before.instructions_sha256, None);
    assert_eq!(
        (before.model.as_str(), before.compute.as_str()),
        ("claude", "default")
    );

    sqlx::query!(
        "UPDATE agent_session SET instructions = 'private words' WHERE id = $1",
        session.as_uuid(),
    )
    .execute(&pool)
    .await
    .unwrap();
    let after = facts(&pool).setup(session).await.unwrap().unwrap();
    assert_eq!(
        after.instructions_sha256,
        Some(instructions_sha256("private words"))
    );
    assert!(!format!("{after:?}").contains("private words"));

    assert_eq!(
        facts(&pool).setup(AgentSessionId::new()).await.unwrap(),
        None
    );
}

async fn access_of(pool: &PgPool, session: AgentSessionId) -> Access {
    let setup = facts(pool).setup(session).await.unwrap().unwrap();
    setup.access.unwrap()
}

fn persons(approved: i64, denied: i64, preapproved: i64) -> Access {
    Access {
        session_owner: "person".to_owned(),
        approved,
        denied,
        preapproved,
    }
}

async fn insert_tool_approvals(pool: &PgPool, session: AgentSessionId, server: &str) {
    for status in ["approved", "denied", "pending", "expired", "cancelled"] {
        sqlx::query!(
            r#"
            INSERT INTO agent_session_tool_approval
                (id, agent_session_id, turn_action_id, request_id, owner_id, requested_by,
                 server_slug, server_name, tool_name, arguments, status)
            SELECT $1, id, $1, '1', owner_id, 'macro|other@example.com', $4, 'private',
                   'private', '{"text": "private words"}', $2
            FROM agent_session WHERE id = $3
            "#,
            rox_uuid::generate_uuid_v7(),
            status,
            session.as_uuid(),
            server,
        )
        .execute(pool)
        .await
        .unwrap();
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn access_counts_the_tool_calls_the_owner_answered_for(pool: PgPool) {
    let session = seed_session(&pool).await;
    assert_eq!(access_of(&pool, session).await, persons(0, 0, 0));

    insert_tool_approvals(&pool, seed_session(&pool).await, "macro").await;
    assert_eq!(access_of(&pool, session).await, persons(0, 0, 0));

    insert_tool_approvals(&pool, session, "macro").await;
    insert_tool_approvals(&pool, session, "google_drive").await;
    assert_eq!(access_of(&pool, session).await, persons(2, 2, 0));
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn access_counts_a_personal_bots_requests_once(pool: PgPool) {
    let (session, other) = (seed_session(&pool).await, seed_session(&pool).await);
    sqlx::query!("UPDATE bots SET personal = true")
        .execute(&pool)
        .await
        .unwrap();
    // Its held Rox calls are its requests a second time.
    insert_tool_approvals(&pool, session, "macro").await;

    let (executed, elsewhere) = (Uuid::from_u128(1), Uuid::from_u128(2));
    let id = rox_uuid::generate_uuid_v7;
    for (id, session, status) in [
        (executed, session, "executed"),
        (id(), session, "approved"),
        (id(), session, "denied"),
        (id(), session, "pending"),
        (id(), session, "expired"),
        (id(), session, "cancelled"),
        (elsewhere, other, "executed"),
    ] {
        sqlx::query!(
            r#"
            INSERT INTO bot_action_requests
                (id, bot_id, user_id, agent_session_id, action_type, operation, summary,
                 recipients, content, digest, from_program, status, created_at, expires_at)
            SELECT $1, bot_id, owner_id, id, 'send_email', 'send', 'private words',
                   '{private@example.com}', '{"text": "private words"}', 'digest', false, $2,
                   now(), now()
            FROM agent_session WHERE id = $3
            "#,
            id,
            status,
            session.as_uuid(),
        )
        .execute(&pool)
        .await
        .unwrap();
    }
    assert_eq!(access_of(&pool, session).await, persons(2, 1, 0));

    for (session, outcome, grant, request) in [
        // Counted as its request above.
        (session, "executed", None, Some(executed)),
        // Approved in the other session, used here.
        (session, "executed", None, Some(elsewhere)),
        // Under a standing permission, and under a mode.
        (session, "executed", Some(id()), None),
        (session, "executed", None, None),
        // A trial run only drafts.
        (session, "draft", None, None),
        (other, "executed", None, None),
    ] {
        sqlx::query!(
            r#"
            INSERT INTO bot_external_actions
                (id, bot_id, agent_session_id, action_type, summary, outcome, grant_id,
                 request_id, created_at)
            SELECT $1, bot_id, id, 'send_email', 'private words', $2, $3, $4, now()
            FROM agent_session WHERE id = $5
            "#,
            id(),
            outcome,
            grant,
            request,
            session.as_uuid(),
        )
        .execute(&pool)
        .await
        .unwrap();
    }
    assert_eq!(access_of(&pool, session).await, persons(3, 1, 2));

    // A connected app's write can wait for the owner after the bot's own
    // question, or without one.
    insert_tool_approvals(&pool, session, "google_drive").await;
    assert_eq!(access_of(&pool, session).await, persons(4, 2, 2));
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn access_names_a_teammates_own_session(pool: PgPool) {
    let session = seed_session(&pool).await;
    sqlx::query!(
        r#"
        WITH teammate AS (
            INSERT INTO "User" (id, email, rox_user_id)
            SELECT 'macro|helper@agents.macro.invalid', 'helper@agents.macro.invalid', rox_user_id
            FROM "User" LIMIT 1
            RETURNING id
        )
        UPDATE agent_session SET owner_id = teammate.id FROM teammate WHERE agent_session.id = $1
        "#,
        session.as_uuid(),
    )
    .execute(&pool)
    .await
    .unwrap();
    assert_eq!(access_of(&pool, session).await.session_owner, "agent");
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn actions_are_counted_with_the_invocations_behind_them(pool: PgPool) {
    let session = seed_session(&pool).await;
    assert_eq!(facts(&pool).actions(session).await.unwrap(), None);

    let (first, second) = (Uuid::from_u128(1), Uuid::from_u128(2));
    insert_action(&pool, session, "edited", first).await;
    insert_action(&pool, session, "edited", second).await;
    insert_action(&pool, session, "opened", first).await;

    let actions = facts(&pool).actions(session).await.unwrap().unwrap();
    assert_eq!(
        actions,
        Actions {
            counts: vec![ActionCount {
                verb: Some("documents.update".to_owned()),
                action: "edited".to_owned(),
                entity_type: "document".to_owned(),
                count: 2,
            }],
            invocations: vec![second, first],
            truncated: false,
        }
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_result_is_the_latest_only_while_the_last_capture_ended_with_it(pool: PgPool) {
    let session = seed_session(&pool).await;
    let changesets = PgChangesetRepo::new(pool.clone());
    assert_eq!(facts(&pool).latest_result(session).await.unwrap(), None);

    let changeset = Changeset {
        id: ChangesetId::new(),
        session,
        source: ChangesetSource::GithubPullRequest,
        range: ChangesetRange {
            repository: Some("https://github.com/example/app".to_owned()),
            base: GitRef::named("main"),
            head: GitRef::named("work"),
        },
        files: vec![],
        additions: 0,
        deletions: 0,
        patch_bytes: 0,
        truncated: false,
        captured_at: Utc::now(),
    };
    let captured = Some(changeset.id.as_uuid());
    changesets
        .record_changeset(&changeset, None, Utc::now())
        .await
        .unwrap();
    assert_eq!(facts(&pool).latest_result(session).await.unwrap(), captured);

    changesets.begin_attempt(session, Utc::now()).await.unwrap();
    assert_eq!(facts(&pool).latest_result(session).await.unwrap(), None);
    changesets
        .record_failure(session, AttemptOutcome::Failed, None, Utc::now())
        .await
        .unwrap();
    assert_eq!(facts(&pool).latest_result(session).await.unwrap(), None);
    let kept = facts(&pool).changes(session).await.unwrap().unwrap();
    assert_eq!(Some(kept.changeset_id), captured);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn checks_are_those_of_the_asked_commit_in_the_freshest_copy(pool: PgPool) {
    let session = seed_session(&pool).await;
    sqlx::query!(
        "UPDATE agent_session SET pull_request_url = 'https://github.com/Example/App/pull/7' WHERE id = $1",
        session.as_uuid(),
    )
    .execute(&pool)
    .await
    .unwrap();
    for (key, source, age, sha, conclusion) in [
        ("example/app/pull/7", "old", 2, "head", "failure"),
        ("example/app/pull/7", "new", 1, "head", "success"),
        ("example/app/pull/7", "ahead", 0, "next", "failure"),
        ("example/app/pull/70", "other", 0, "head", "failure"),
    ] {
        sqlx::query!(
            r#"
            INSERT INTO foreign_entity
                (id, foreign_entity_id, foreign_entity_source, metadata, stored_for_id,
                 stored_for_auth_entity, updated_at)
            VALUES ($1, $2, 'github_pull_request', $3, $4, 'user', now() - make_interval(days => $5))
            "#,
            rox_uuid::generate_uuid_v7(),
            key,
            serde_json::json!({
                "head": { "ref": "work", "sha": sha },
                "description": "private words",
                "checks": [
                    { "id": 2, "name": "test", "status": "completed", "conclusion": conclusion },
                    { "id": 1, "name": "build", "status": "queued", "conclusion": null },
                ],
            }),
            source,
            age,
        )
        .execute(&pool)
        .await
        .unwrap();
    }

    let repository = "https://github.com/example/app";
    let checks = facts(&pool)
        .checks(session, repository, "head")
        .await
        .unwrap()
        .unwrap();
    let runs: Vec<_> = checks
        .runs
        .iter()
        .map(|run| (run.name.as_str(), run.conclusion.as_deref()))
        .collect();
    assert_eq!(runs, [("build", None), ("test", Some("success"))]);
    for (repository, head_sha) in [
        (repository, "gone"),
        // The session was linked to this pull request after another
        // repository's result with the same head was captured.
        ("https://github.com/example/ap", "head"),
        ("https://github.com/other/app", "head"),
    ] {
        let checks = facts(&pool)
            .checks(session, repository, head_sha)
            .await
            .unwrap();
        assert_eq!(checks, None, "{repository} {head_sha}");
    }
}
