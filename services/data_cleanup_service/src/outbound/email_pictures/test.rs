use std::{
    sync::Mutex,
    time::{Duration, Instant},
};

use email_sfs_mappings_core::copy_source;
use rox_db_migrator::ROX_DB_MIGRATIONS;
use serde_json::json;
use wiremock::matchers::{body_json, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

use super::*;
use crate::outbound::test_support::{bounds, column, ids};

const LINK: Uuid = Uuid::from_u128(0xa1);
const FIRST: Uuid = Uuid::from_u128(1);
const SECOND: Uuid = Uuid::from_u128(2);

#[derive(Default)]
struct FakeFiles {
    refuse: Option<Uuid>,
    deleted: Mutex<Vec<Uuid>>,
}

impl StoredFiles for FakeFiles {
    async fn delete(&self, file: Uuid) -> Result<(), Report> {
        if self.refuse == Some(file) {
            bail!("refused");
        }
        self.deleted.lock().unwrap().push(file);
        Ok(())
    }
}

fn url(file: Uuid) -> String {
    format!("https://static-file-service.example.com/file/{file}")
}

fn picture(file: Uuid) -> String {
    format!(r#"<p>Hello</p><img src="{}?width=40">"#, url(file))
}

/// A mapping row written at `created_at`.
async fn row(pool: &PgPool, source: &str, file: Uuid, created_at: &str) {
    sqlx::query(
        "INSERT INTO email_sfs_mappings (source, destination, created_at) VALUES ($1, $2, $3::timestamptz)",
    )
    .bind(source)
    .bind(url(file))
    .bind(created_at)
    .execute(pool)
    .await
    .unwrap();
}

/// A file a new email can still be handed.
async fn shared(pool: &PgPool, file: Uuid, created_at: &str) {
    row(
        pool,
        &format!("https://example.com/{file}"),
        file,
        created_at,
    )
    .await;
}

/// A file that was retired, or uploaded for one email only.
async fn copy(pool: &PgPool, file: Uuid, created_at: &str) {
    row(pool, &copy_source(&url(file)), file, created_at).await;
}

async fn mailbox(pool: &PgPool) {
    sqlx::query(
        "INSERT INTO email_links (id, rox_id, fusionauth_user_id, email_address, provider)
         VALUES ($1, 'macro|a@example.com', 'fa', 'a@example.com', 'GMAIL')",
    )
    .bind(LINK)
    .execute(pool)
    .await
    .unwrap();
}

async fn email(pool: &PgPool, id: u128, html: &str) {
    let id = Uuid::from_u128(id);
    sqlx::query("INSERT INTO email_threads (id, link_id) VALUES ($1, $2)")
        .bind(id)
        .bind(LINK)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO email_messages (id, thread_id, link_id, body_html_sanitized) VALUES ($1, $1, $2, $3)",
    )
    .bind(id)
    .bind(LINK)
    .bind(html)
    .execute(pool)
    .await
    .unwrap();
}

async fn sources(pool: &PgPool) -> Vec<String> {
    column(
        pool,
        "SELECT source FROM email_sfs_mappings ORDER BY source",
    )
    .await
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn only_pictures_no_email_or_contact_uses_are_due(pool: PgPool) {
    mailbox(&pool).await;
    let file = |n: u128| Uuid::from_u128(0x100 + n);
    // Used by an email in the second batch, a contact, a signature, a chat message, and
    // a picture attached to one.
    for id in 1..=100 {
        email(&pool, id, "<p>No picture</p>").await;
    }
    email(&pool, 101, &picture(file(1))).await;
    sqlx::query(
        "INSERT INTO email_contacts (id, link_id, email_address, sfs_photo_url) VALUES ($1, $2, 'b@example.com', $3)",
    )
    .bind(Uuid::from_u128(0xc1))
    .bind(LINK)
    .bind(url(file(2)))
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query("INSERT INTO email_settings (link_id, signature) VALUES ($1, $2)")
        .bind(LINK)
        .bind(picture(file(3)))
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO comms_messages (id, sender_id, content, parent_entity_type, parent_entity_id)
         VALUES ($1, 'macro|a@example.com', $2, 'document', 'doc')",
    )
    .bind(Uuid::from_u128(0xd1))
    .bind(format!("![]({})", url(file(4))))
    .execute(&pool)
    .await
    .unwrap();
    for (n, kind) in [
        (5, "static/image"),
        (6, "static/video"),
        (7, "static/audio"),
    ] {
        sqlx::query(
            "INSERT INTO comms_attachments (id, message_id, entity_type, entity_id)
             VALUES ($1, $2, $3, $4)",
        )
        .bind(file(n))
        .bind(Uuid::from_u128(0xd1))
        .bind(kind)
        .bind(file(n).to_string())
        .execute(&pool)
        .await
        .unwrap();
    }
    for n in 1..=7 {
        shared(&pool, file(n), "2026-01-01").await;
    }
    shared(&pool, SECOND, "2026-01-02").await;
    copy(&pool, FIRST, "2026-01-01").await;
    // Handed out so recently that its email may not be stored yet.
    shared(&pool, file(9), "2026-03-02T12:00:00Z").await;
    sqlx::query("INSERT INTO email_sfs_mappings (source, destination) VALUES ('odd', 'nowhere')")
        .execute(&pool)
        .await
        .unwrap();

    let due = due(&pool, &bounds(10)).await.unwrap();

    assert_eq!(ids(&due), [FIRST.to_string(), SECOND.to_string()]);
    assert_eq!((due.count, due.held), (2, 1));
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_shared_picture_is_retired_first_and_erased_by_a_later_run(pool: PgPool) {
    shared(&pool, FIRST, "2026-01-01").await;
    let files = FakeFiles::default();

    let first = erase(&pool, &files, &bounds(10)).await.unwrap();

    assert_eq!((first.erased, first.queued), (0, 1));
    assert_eq!(*files.deleted.lock().unwrap(), Vec::<Uuid>::new());
    assert_eq!(sources(&pool).await, [copy_source(&url(FIRST))]);

    // The retired row is dated by the database's clock, which this run's
    // time is behind, so it is too young again.
    let again = erase(&pool, &files, &bounds(10)).await.unwrap();
    assert_eq!(again, Erased::default());

    let mut later = bounds(10);
    later.now = Utc::now() + UNUSED_PICTURE_GRACE + chrono::TimeDelta::minutes(1);
    let last = erase(&pool, &files, &later).await.unwrap();
    assert_eq!((last.erased, last.queued), (1, 0));
    assert_eq!(*files.deleted.lock().unwrap(), [FIRST]);
    assert_eq!(sources(&pool).await, Vec::<String>::new());
}

/// An email handed the file just before it was retired is stored after.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_retired_picture_an_email_uses_again_is_kept(pool: PgPool) {
    mailbox(&pool).await;
    copy(&pool, FIRST, "2026-01-01").await;
    email(&pool, 1, &picture(FIRST)).await;
    let files = FakeFiles::default();

    let run = erase(&pool, &files, &bounds(10)).await.unwrap();

    assert_eq!(run, Erased::default());
    assert_eq!(sources(&pool).await.len(), 1);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_file_with_a_shared_row_is_never_erased_by_its_copy_row(pool: PgPool) {
    copy(&pool, FIRST, "2026-01-01").await;
    shared(&pool, FIRST, "2026-01-01").await;
    let files = FakeFiles::default();

    let run = erase(&pool, &files, &bounds(10)).await.unwrap();

    assert_eq!((run.erased, run.queued), (0, 1));
    assert_eq!(*files.deleted.lock().unwrap(), Vec::<Uuid>::new());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn the_limit_takes_the_oldest_and_a_failed_file_keeps_its_row(pool: PgPool) {
    copy(&pool, SECOND, "2026-01-02").await;
    copy(&pool, FIRST, "2026-01-01").await;
    let files = FakeFiles {
        refuse: Some(FIRST),
        ..Default::default()
    };

    let one = erase(&pool, &files, &bounds(1)).await.unwrap();
    assert_eq!((one.erased, one.failed), (0, vec![FIRST.to_string()]));
    assert_eq!(sources(&pool).await.len(), 2);

    let both = erase(&pool, &files, &bounds(10)).await.unwrap();
    assert_eq!((both.erased, both.failed), (1, vec![FIRST.to_string()]));
    assert_eq!(sources(&pool).await, [copy_source(&url(FIRST))]);
}

/// A search cut short has not seen every email, so nothing counts as unused.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_search_that_ran_out_of_time_erases_nothing(pool: PgPool) {
    copy(&pool, FIRST, "2026-01-01").await;
    let files = FakeFiles::default();
    let mut over = bounds(10);
    over.stop_at = Instant::now() - Duration::from_secs(1);

    assert!(due(&pool, &over).await.is_err());
    assert!(erase(&pool, &files, &over).await.is_err());

    assert_eq!(*files.deleted.lock().unwrap(), Vec::<Uuid>::new());
    assert_eq!(sources(&pool).await.len(), 1);
}

/// What a delete makes of the static file service's answer.
async fn deleted_after(answer: ResponseTemplate) -> bool {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/internal/file/bulk-delete"))
        .and(body_json(json!({ "file_ids": [FIRST] })))
        .respond_with(answer)
        .expect(1)
        .mount(&server)
        .await;
    StaticFileServiceClient::try_new_without_redirects("key".into(), server.uri())
        .unwrap()
        .delete(FIRST)
        .await
        .is_ok()
}

#[tokio::test]
async fn only_an_answer_about_the_file_counts_as_deleted() {
    let answer = |file: Uuid, success: bool, error: Option<&str>| {
        ResponseTemplate::new(200).set_body_json(json!({
            "total": 1,
            "succeeded": u8::from(success),
            "failed": u8::from(!success),
            "results": [{ "file_id": file, "success": success, "error": error }],
        }))
    };
    assert!(deleted_after(answer(FIRST, true, None)).await);
    assert!(deleted_after(answer(FIRST, false, Some("not found"))).await);
    assert!(!deleted_after(answer(FIRST, false, Some("failed to delete s3 object"))).await);
    assert!(!deleted_after(answer(SECOND, true, None)).await);
    // A wrong address, and an outage.
    assert!(!deleted_after(ResponseTemplate::new(404)).await);
    assert!(!deleted_after(ResponseTemplate::new(503)).await);
}

#[test]
fn ids_are_found_in_any_url_form() {
    let file = Uuid::from_u128(0x0123_4567_89ab_cdef_0123_4567_89ab_cdef);
    for text in [
        url(file),
        format!("https://other.example.com/x%2F{file}%3Fwidth%3D4"),
        format!(
            r#"srcset="https://a.example/file/{} 2x""#,
            file.to_string().to_uppercase()
        ),
    ] {
        assert_eq!(
            stored_file_uses::file_ids(&text).collect::<Vec<_>>(),
            [file],
            "{text}"
        );
    }
    assert_eq!(stored_file_uses::file_ids("no-id-here").count(), 0);
}
