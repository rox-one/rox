use super::*;
use email_sfs_mappings_core::copy_source;
use rox_db_migrator::ROX_DB_MIGRATIONS;

fn url(file: &str) -> String {
    format!("https://files.example.com/file/{file}")
}

async fn rows(store: &PgSfsMappings) -> Vec<(String, String)> {
    store
        .page("", 100)
        .await
        .unwrap()
        .into_iter()
        .map(|row| (row.source, row.destination))
        .collect()
}

async fn insert(store: &PgSfsMappings, source: &str, destination: &str) -> u64 {
    store
        .insert_sfs_mappings(&HashMap::from([(source.into(), destination.into())]))
        .await
        .unwrap()
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn an_upload_that_lost_its_source_is_kept_as_a_copy(pool: PgPool) {
    let store = PgSfsMappings::new(pool);
    let source = "https://example.com/logo.png";

    assert_eq!(insert(&store, source, &url("first")).await, 1);
    assert_eq!(insert(&store, source, &url("first")).await, 0);
    assert_eq!(insert(&store, source, &url("second")).await, 0);

    assert_eq!(
        rows(&store).await,
        [
            (copy_source(&url("second")), url("second")),
            (source.to_owned(), url("first")),
        ]
    );
    assert_eq!(
        store.fetch_sfs_mapping(source).await.unwrap(),
        Some(url("first"))
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_source_too_long_to_index_is_kept_as_a_copy(pool: PgPool) {
    let store = PgSfsMappings::new(pool);
    let source = format!("https://example.com/{}", "a".repeat(2000));

    assert_eq!(insert(&store, &source, &url("long")).await, 0);

    assert_eq!(
        rows(&store).await,
        [(copy_source(&url("long")), url("long"))]
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_retired_mapping_answers_no_lookup_and_starts_its_time_again(pool: PgPool) {
    let store = PgSfsMappings::new(pool.clone());
    let source = "https://example.com/logo.png";
    insert(&store, source, &url("logo")).await;
    sqlx::query("UPDATE email_sfs_mappings SET created_at = now() - interval '9 days'")
        .execute(&pool)
        .await
        .unwrap();
    let old = store.page("", 10).await.unwrap().remove(0);

    assert!(store.retire(&old).await.unwrap());
    assert!(!store.retire(&old).await.unwrap(), "already retired");

    assert_eq!(store.fetch_sfs_mapping(source).await.unwrap(), None);
    let copies = store.page("", 10).await.unwrap();
    assert_eq!(copies.len(), 1);
    assert!(copies[0].is_copy());
    assert_eq!(copies[0].destination, url("logo"));
    assert!(copies[0].created_at > old.created_at + chrono::TimeDelta::days(8));

    store.forget(&copies[0]).await.unwrap();
    assert_eq!(rows(&store).await, []);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_source_uploaded_again_since_it_was_read_is_not_retired(pool: PgPool) {
    let store = PgSfsMappings::new(pool);
    let source = "https://example.com/logo.png";
    insert(&store, source, &url("new")).await;
    let mut stale = store.page("", 10).await.unwrap().remove(0);
    stale.destination = url("old");

    assert!(!store.retire(&stale).await.unwrap());

    assert_eq!(rows(&store).await, [(source.to_owned(), url("new"))]);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn pages_follow_each_other_in_source_order(pool: PgPool) {
    let store = PgSfsMappings::new(pool);
    for file in ["b", "a", "c"] {
        insert(&store, &format!("https://example.com/{file}"), &url(file)).await;
    }

    let first = store.page("", 2).await.unwrap();
    let second = store.page(&first[1].source, 2).await.unwrap();

    let sources = |page: Vec<StoredMapping>| -> Vec<String> {
        page.into_iter().map(|row| row.destination).collect()
    };
    assert_eq!(sources(first), [url("a"), url("b")]);
    assert_eq!(sources(second), [url("c")]);
}
