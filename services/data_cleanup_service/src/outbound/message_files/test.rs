use std::{
    collections::HashSet,
    sync::Mutex,
    time::{Duration, Instant},
};

use rox_db_migrator::ROX_DB_MIGRATIONS;

use super::*;
use crate::outbound::test_support::{bounds, column, ids};

const FILE: Uuid = Uuid::from_u128(0xf1);
const OTHER: Uuid = Uuid::from_u128(0xf2);
const SENDER: &str = "macro|a@example.com";
const DUE: &str = "2026-03-02T00:00:00Z";

/// Both services: files owned by the sender, and documents by id.
#[derive(Default)]
struct Fake {
    owner: Option<&'static str>,
    documents: HashMap<&'static str, String>,
    unreachable: bool,
    refuse: HashSet<Uuid>,
    deleted: Mutex<Vec<Uuid>>,
}

impl Fake {
    fn new() -> Self {
        Self {
            owner: Some(SENDER),
            ..Self::default()
        }
    }

    fn deleted(&self) -> Vec<Uuid> {
        self.deleted.lock().unwrap().clone()
    }
}

impl FileOwners for Fake {
    async fn owner(&self, _file: Uuid) -> Result<Option<String>, Report> {
        Ok(self.owner.map(str::to_owned))
    }
}

impl StoredFiles for Fake {
    async fn delete(&self, file: Uuid) -> Result<(), Report> {
        if self.refuse.contains(&file) {
            bail!("refused");
        }
        self.deleted.lock().unwrap().push(file);
        Ok(())
    }
}

impl DocumentContents for Fake {
    async fn read(&self, id: &str) -> Result<Option<String>, Report> {
        if self.unreachable {
            bail!("unreachable");
        }
        Ok(self.documents.get(id).cloned())
    }
}

/// A file a message sent on 1 February let go of.
async fn removed(pool: &PgPool, file: Uuid, check_at: &str) {
    sqlx::query(
        "INSERT INTO comms_removed_files (file_id, user_id, attached_at, check_at)
         VALUES ($1, $2, '2026-02-01T00:00:00Z', $3::timestamptz)",
    )
    .bind(file)
    .bind(SENDER)
    .bind(check_at)
    .execute(pool)
    .await
    .unwrap();
}

async fn user(pool: &PgPool, picture: Option<String>) {
    sqlx::query(
        "INSERT INTO rox_user (id, username, email, stripe_customer_id)
         VALUES ('00000000-0000-0000-0000-0000000000b1', 'a', 'a@example.com', 'a')
         ON CONFLICT DO NOTHING",
    )
    .execute(pool)
    .await
    .unwrap();
    sqlx::query(
        r#"INSERT INTO "User" (id, email, rox_user_id, "profilePicture")
           VALUES ($1, 'a@example.com', '00000000-0000-0000-0000-0000000000b1', $2)
           ON CONFLICT DO NOTHING"#,
    )
    .bind(SENDER)
    .bind(picture)
    .execute(pool)
    .await
    .unwrap();
}

async fn document(pool: &PgPool, id: &str, location: &str, edited_at: &str) {
    user(pool, None).await;
    sqlx::query(
        r#"INSERT INTO "Document" (id, name, owner, "fileType", "contentLocation", "updatedAt")
           VALUES ($1, 'x', $2, 'md', $3, $4::timestamp)"#,
    )
    .bind(id)
    .bind(SENDER)
    .bind(location)
    .bind(edited_at)
    .execute(pool)
    .await
    .unwrap();
}

async fn waiting(pool: &PgPool) -> Vec<String> {
    column(
        pool,
        "SELECT to_char(check_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') FROM comms_removed_files ORDER BY file_id",
    )
    .await
}

/// Neither the preview nor an erasing run takes `FILE`.
async fn assert_held(pool: &PgPool, fake: &Fake) {
    let due = due(pool, fake, fake, &bounds(10)).await.unwrap();
    assert_eq!((due.count, due.held), (0, 1));
    assert_eq!(
        waiting(pool).await,
        ["2026-03-02"],
        "a preview writes nothing"
    );
    let run = erase(pool, fake, fake, &bounds(10)).await.unwrap();
    assert_eq!(run, Erased::default());
    assert!(fake.deleted().is_empty());
    assert_eq!(
        waiting(pool).await,
        ["2026-04-02"],
        "looked at again in a month"
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_file_nothing_shows_is_erased_once_its_day_is_over(pool: PgPool) {
    removed(&pool, FILE, DUE).await;
    removed(&pool, OTHER, "2026-03-03T01:00:00Z").await;
    let fake = Fake::new();
    let listed = due(&pool, &fake, &fake, &bounds(10)).await.unwrap();
    assert_eq!(ids(&listed), [FILE.to_string()]);
    assert_eq!((listed.count, listed.held), (1, 0));
    let run = erase(&pool, &fake, &fake, &bounds(10)).await.unwrap();
    assert_eq!(run.erased, 1);
    assert_eq!(fake.deleted(), [FILE]);
    assert_eq!(waiting(&pool).await, ["2026-03-03"]);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_file_two_messages_let_go_of_waits_for_the_later_one(pool: PgPool) {
    removed(&pool, FILE, DUE).await;
    sqlx::query(
        "INSERT INTO comms_removed_files VALUES ($1, 'macro|b@example.com', now(), '2026-03-04')",
    )
    .bind(FILE)
    .execute(&pool)
    .await
    .unwrap();
    let fake = Fake::new();
    let due = due(&pool, &fake, &fake, &bounds(10)).await.unwrap();
    assert_eq!(due, Due::default());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_file_a_profile_picture_uses_is_kept(pool: PgPool) {
    removed(&pool, FILE, DUE).await;
    let picture = format!("https://files.example.com/file/{FILE}");
    user(&pool, Some(picture)).await;
    assert_held(&pool, &Fake::new()).await;
}

/// No list of columns has to know a new table, whatever type names the file.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_file_any_new_column_names_is_kept(pool: PgPool) {
    for (column_type, value) in [
        ("uuid", FILE.to_string()),
        ("uuid[]", format!("{{{FILE}}}")),
        ("text[]", format!("{{/file/{FILE}}}")),
        ("jsonb", format!(r#"{{"image": ["{FILE}"]}}"#)),
        ("varchar(80)", FILE.to_string().to_uppercase()),
    ] {
        sqlx::raw_sql(&format!(
            r#"TRUNCATE comms_removed_files; DROP TABLE IF EXISTS "New table";
               CREATE TABLE "New table" (n int, "Some column" {column_type});
               INSERT INTO "New table" SELECT n FROM generate_series(1, 250) n;
               INSERT INTO "New table" VALUES (0, '{value}');"#
        ))
        .execute(&pool)
        .await
        .unwrap();
        removed(&pool, FILE, DUE).await;
        assert_held(&pool, &Fake::new()).await;
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_file_a_document_shows_is_kept(pool: PgPool) {
    removed(&pool, FILE, DUE).await;
    document(&pool, "doc", "sync_service", "2026-01-01").await;
    let mut fake = Fake::new();
    fake.documents
        .insert("doc", format!(r#"{{"src":"{FILE}"}}"#));
    assert_held(&pool, &fake).await;
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_file_a_description_shows_is_kept(pool: PgPool) {
    removed(&pool, FILE, DUE).await;
    let surface = "00000000-0000-0000-0000-0000000000a1";
    sqlx::query(
        "INSERT INTO collab_surfaces (id, parent_entity_type, parent_entity_id, state)
         VALUES ($1::uuid, 'form', $1::uuid, 'ready')",
    )
    .bind(surface)
    .execute(&pool)
    .await
    .unwrap();
    let mut fake = Fake::new();
    fake.documents.insert(surface, FILE.to_string());
    assert_held(&pool, &fake).await;
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn an_unread_document_holds_only_files_sent_before_its_last_edit(pool: PgPool) {
    removed(&pool, FILE, DUE).await;
    document(&pool, "old", "object_storage", "2026-01-30").await;
    let fake = Fake::new();
    let before = due(&pool, &fake, &fake, &bounds(10)).await.unwrap();
    assert_eq!((before.count, before.held), (1, 0));
    document(&pool, "edited", "object_storage", "2026-02-02").await;
    assert_held(&pool, &fake).await;
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn nothing_is_decided_when_documents_cannot_be_read(pool: PgPool) {
    removed(&pool, FILE, DUE).await;
    document(&pool, "doc", "sync_service", "2026-01-01").await;
    let mut fake = Fake::new();
    // A wrong address answers 404 for every document.
    assert!(due(&pool, &fake, &fake, &bounds(10)).await.is_err());
    fake.unreachable = true;
    assert!(erase(&pool, &fake, &fake, &bounds(10)).await.is_err());
    assert!(fake.deleted().is_empty());
    assert_eq!(waiting(&pool).await, ["2026-03-02"]);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn nothing_is_decided_when_the_time_is_up(pool: PgPool) {
    removed(&pool, FILE, DUE).await;
    let fake = Fake::new();
    let mut bounds = bounds(10);
    bounds.stop_at = Instant::now() - Duration::from_secs(1);
    assert!(erase(&pool, &fake, &fake, &bounds).await.is_err());
    assert!(fake.deleted().is_empty());
    assert_eq!(waiting(&pool).await, ["2026-03-02"]);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_file_someone_else_uploaded_is_kept_and_forgotten(pool: PgPool) {
    removed(&pool, FILE, DUE).await;
    let fake = Fake {
        owner: Some("macro|b@example.com"),
        ..Fake::new()
    };
    let due = due(&pool, &fake, &fake, &bounds(10)).await.unwrap();
    assert_eq!((due.count, due.held), (0, 1));
    let run = erase(&pool, &fake, &fake, &bounds(10)).await.unwrap();
    assert_eq!(run, Erased::default());
    assert!(fake.deleted().is_empty());
    assert!(waiting(&pool).await.is_empty());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_file_the_service_does_not_know_is_kept_on_record(pool: PgPool) {
    removed(&pool, FILE, DUE).await;
    let fake = Fake {
        owner: None,
        ..Fake::new()
    };
    assert_held(&pool, &fake).await;
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn the_limit_holds_and_a_refused_file_stays_on_record(pool: PgPool) {
    removed(&pool, FILE, "2026-03-01T00:00:00Z").await;
    removed(&pool, OTHER, DUE).await;
    let mut fake = Fake::new();
    fake.refuse.insert(FILE);
    let run = erase(&pool, &fake, &fake, &bounds(1)).await.unwrap();
    assert_eq!((run.erased, run.failed), (0, vec![FILE.to_string()]));
    assert_eq!(waiting(&pool).await, ["2026-03-01", "2026-03-02"]);
    fake.refuse.clear();
    let run = erase(&pool, &fake, &fake, &bounds(10)).await.unwrap();
    assert_eq!(run.erased, 2);
    assert!(waiting(&pool).await.is_empty());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_file_let_go_of_again_since_the_search_is_kept(pool: PgPool) {
    removed(&pool, FILE, "2026-03-04T00:00:00Z").await;
    let fake = Fake::new();
    assert!(!erase_file(&pool, &fake, FILE, &bounds(1)).await.unwrap());
    assert!(fake.deleted().is_empty());
}
