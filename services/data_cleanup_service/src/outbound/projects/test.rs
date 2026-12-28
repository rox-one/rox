use rox_db_migrator::ROX_DB_MIGRATIONS;

use super::*;
use crate::outbound::test_support::{FakeEventBroker, bounds, column, ids};

const TREE: &str = "10000000-0000-4000-8000-000000000001";
const TREE_CHILD: &str = "10000000-0000-4000-8000-000000000002";
const HOLDER: &str = "20000000-0000-4000-8000-000000000001";
const HOLDER_CHILD: &str = "20000000-0000-4000-8000-000000000002";
const HOLDER_LIVE: &str = "20000000-0000-4000-8000-000000000003";
const RECENT: &str = "30000000-0000-4000-8000-000000000001";

/// An expired tree whose parent was trashed first, and an expired tree with a
/// live project at its bottom.
async fn seed(pool: &PgPool) {
    for (id, parent, deleted_at) in [
        (TREE, None, Some("2026-01-01 00:00:00")),
        (TREE_CHILD, Some(TREE), Some("2026-01-05 00:00:00")),
        (HOLDER, None, Some("2026-01-01 00:00:00")),
        (HOLDER_CHILD, Some(HOLDER), Some("2026-01-01 00:00:00")),
        (HOLDER_LIVE, Some(HOLDER_CHILD), None),
        (RECENT, None, Some("2026-02-02 00:00:00")),
    ] {
        sqlx::query(
            r#"INSERT INTO "Project" (id, name, "userId", "parentId", "deletedAt")
               VALUES ($1, 'p', 'macro|owner@example.com', $2, $3::timestamp)"#,
        )
        .bind(id)
        .bind(parent)
        .bind(deleted_at)
        .execute(pool)
        .await
        .unwrap();
    }
    sqlx::query(
        r#"INSERT INTO "Document" (id, name, owner, "projectId")
           VALUES ('inside', 'd', 'macro|owner@example.com', $1)"#,
    )
    .bind(TREE_CHILD)
    .execute(pool)
    .await
    .unwrap();
}

const LEFT: &str = r#"SELECT id FROM "Project" ORDER BY id"#;

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn counts_what_a_live_child_holds_apart(pool: PgPool) {
    seed(&pool).await;
    let due = due(&pool, &bounds(1)).await.unwrap();
    assert_eq!((due.count, due.held), (2, 2));
    assert_eq!(ids(&due), [TREE, TREE_CHILD]);
    assert_eq!(column(&pool, LEFT).await.len(), 6);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn erases_children_first_and_never_a_live_child(pool: PgPool) {
    seed(&pool).await;
    let events = FakeEventBroker::default();
    let run = erase(&pool, &events, &bounds(10)).await.unwrap();
    assert_eq!((run.erased, run.failed.len()), (2, 0));
    assert_eq!(events.published(), [TREE_CHILD, TREE]);
    assert_eq!(
        column(&pool, LEFT).await,
        [HOLDER, HOLDER_CHILD, HOLDER_LIVE, RECENT]
    );
    assert_eq!(
        column(
            &pool,
            r#"SELECT id FROM "Document" WHERE "projectId" IS NULL"#
        )
        .await,
        ["inside"],
        "a document outlives its project"
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn the_limit_leaves_the_parent(pool: PgPool) {
    seed(&pool).await;
    let run = erase(&pool, &FakeEventBroker::default(), &bounds(1))
        .await
        .unwrap();
    assert_eq!(run.erased, 1);
    assert!(column(&pool, LEFT).await.contains(&TREE.to_string()));
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_failure_keeps_its_project_and_its_parents(pool: PgPool) {
    seed(&pool).await;
    sqlx::query(
        r#"INSERT INTO "Project" (id, name, "userId", "deletedAt")
           VALUES ('not-a-uuid', 'p', 'macro|owner@example.com', '2026-01-01')"#,
    )
    .execute(&pool)
    .await
    .unwrap();
    let events = FakeEventBroker {
        refuse: vec![TREE_CHILD],
        ..Default::default()
    };
    let run = erase(&pool, &events, &bounds(10)).await.unwrap();
    assert_eq!(run.erased, 0);
    assert_eq!(run.failed, ["not-a-uuid", TREE_CHILD]);
    assert_eq!(column(&pool, LEFT).await.len(), 7);
}
