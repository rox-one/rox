//! Where a stored file of an email may still be used.
//!
//! Every column that email, contacts, chat messages and profiles show a stored
//! file from is read here. A new one must be added, or the jobs erase files it
//! uses. Rich documents and AI chats are not searched: a picture pasted from
//! an email there doesn't outlive the email. Files are compared by id, because
//! the host in a stored URL depends on when it was written.

use std::collections::HashMap;

use futures::TryStreamExt as _;
use lazy_regex::regex;
use rootcause::Report;
use sqlx::PgPool;
use uuid::Uuid;

use crate::domain::Bounds;

/// Emails read at once. Each can hold megabytes of HTML.
const EMAIL_BATCH: i64 = 100;
/// Chat messages and contacts read at once.
const ROW_BATCH: i64 = 2_000;

/// Every id in `text`, in order. One inside a longer token counts too: that
/// can only keep a file.
pub(super) fn file_ids(text: &str) -> impl Iterator<Item = Uuid> {
    regex!(r"[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}")
        .find_iter(text)
        .filter_map(|id| Uuid::parse_str(id.as_str()).ok())
}

/// Remove every file that `text` names from `files`.
pub(super) fn drop_named<T>(files: &mut HashMap<Uuid, T>, text: &str) {
    for file in file_ids(text) {
        files.remove(&file);
    }
}

/// One row's text, and where it is in its table.
struct Text {
    id: Uuid,
    text: String,
}

/// Remove every file that is still used from `files`. `false` when the run's
/// time was up first, so what is left was not looked for everywhere.
#[tracing::instrument(name = "data_cleanup.find_used_files", skip_all, fields(candidates = files.len(), unused = tracing::field::Empty), err)]
pub(super) async fn drop_used<T>(
    pool: &PgPool,
    bounds: &Bounds,
    files: &mut HashMap<Uuid, T>,
) -> Result<bool, Report> {
    if files.is_empty() {
        return Ok(true);
    }
    drop_used_in_small_tables(pool, files).await?;
    let finished = drop_used_by_contacts(pool, bounds, files).await?
        && drop_used_by_chat_messages(pool, bounds, files).await?
        && drop_used_by_emails(pool, bounds, files).await?;
    tracing::Span::current().record("unused", files.len());
    Ok(finished)
}

async fn drop_used_by_emails<T>(
    pool: &PgPool,
    bounds: &Bounds,
    files: &mut HashMap<Uuid, T>,
) -> Result<bool, Report> {
    let mut after = Uuid::nil();
    while !files.is_empty() {
        if bounds.out_of_time() {
            return Ok(false);
        }
        let rows = sqlx::query_as!(
            Text,
            r#"SELECT id, concat_ws(' ', body_html_sanitized, body_rox) AS "text!"
               FROM email_messages WHERE id > $1 ORDER BY id LIMIT $2"#,
            after,
            EMAIL_BATCH
        )
        .fetch_all(pool)
        .await?;
        let Some(last) = rows.last() else { break };
        after = last.id;
        rows.iter().for_each(|row| drop_named(files, &row.text));
    }
    Ok(true)
}

async fn drop_used_by_contacts<T>(
    pool: &PgPool,
    bounds: &Bounds,
    files: &mut HashMap<Uuid, T>,
) -> Result<bool, Report> {
    let mut after = Uuid::nil();
    while !files.is_empty() {
        if bounds.out_of_time() {
            return Ok(false);
        }
        let rows = sqlx::query_as!(
            Text,
            r#"SELECT id, concat_ws(' ', sfs_photo_url, original_photo_url) AS "text!"
               FROM email_contacts WHERE id > $1 ORDER BY id LIMIT $2"#,
            after,
            ROW_BATCH
        )
        .fetch_all(pool)
        .await?;
        let Some(last) = rows.last() else { break };
        after = last.id;
        rows.iter().for_each(|row| drop_named(files, &row.text));
    }
    Ok(true)
}

async fn drop_used_by_chat_messages<T>(
    pool: &PgPool,
    bounds: &Bounds,
    files: &mut HashMap<Uuid, T>,
) -> Result<bool, Report> {
    let mut after = Uuid::nil();
    while !files.is_empty() {
        if bounds.out_of_time() {
            return Ok(false);
        }
        let rows = sqlx::query_as!(
            Text,
            r#"SELECT id, content AS "text!" FROM comms_messages
               WHERE id > $1 ORDER BY id LIMIT $2"#,
            after,
            ROW_BATCH
        )
        .fetch_all(pool)
        .await?;
        let Some(last) = rows.last() else { break };
        after = last.id;
        rows.iter().for_each(|row| drop_named(files, &row.text));
    }
    Ok(true)
}

/// Read one column of a small table to its end, so that no statement spans
/// more than one table.
macro_rules! drop_used_in {
    ($pool:expr, $files:expr, $($query:literal),+ $(,)?) => {
        $(
            let mut texts = sqlx::query_scalar!($query).fetch($pool);
            while let Some(text) = texts.try_next().await? {
                drop_named($files, &text);
            }
        )+
    };
}

/// Signatures, unsent and sending email, address books, and profile pictures.
async fn drop_used_in_small_tables<T>(
    pool: &PgPool,
    files: &mut HashMap<Uuid, T>,
) -> Result<(), Report> {
    drop_used_in!(
        pool,
        files,
        r#"SELECT signature AS "text!" FROM email_settings WHERE signature IS NOT NULL"#,
        r#"SELECT signature AS "text!" FROM email_alias_signatures WHERE signature IS NOT NULL"#,
        r#"SELECT concat_ws(' ', request, prepared_content, restore_body_html, restore_body_rox) AS "text!" FROM email_send_attempts"#,
        r#"SELECT concat_ws(' ', desired_content, claimed_content, base_content, remote_snapshot, checkpoint) AS "text!" FROM email_mailbox_drafts"#,
        r#"SELECT plan::text AS "text!" FROM email_draft_transfers"#,
        r#"SELECT frozen_entry::text AS "text!" FROM email_import_items WHERE frozen_entry IS NOT NULL"#,
        r#"SELECT sanitized_html_body AS "text!" FROM rox_inbound_deliveries WHERE sanitized_html_body IS NOT NULL"#,
        r#"SELECT photo_url AS "text!" FROM email_address_book_sources WHERE photo_url IS NOT NULL"#,
        r#"SELECT concat_ws(' ', previous_photo, applied_photo) AS "text!" FROM email_contact_address_book_projection"#,
        r#"SELECT profile_picture AS "text!" FROM rox_user_info WHERE profile_picture IS NOT NULL"#,
        r#"SELECT "profilePicture" AS "text!" FROM "User" WHERE "profilePicture" IS NOT NULL"#,
        r#"SELECT avatar_url AS "text!" FROM bots WHERE avatar_url IS NOT NULL"#,
        r#"SELECT avatar_public_url AS "text!" FROM public_profiles WHERE avatar_public_url IS NOT NULL"#,
        r#"SELECT profile_picture_id::text AS "text!" FROM comms_channels WHERE profile_picture_id IS NOT NULL"#,
        r#"SELECT custom_logo_file_id::text AS "text!" FROM crm_companies WHERE custom_logo_file_id IS NOT NULL"#,
        r#"SELECT entity_id AS "text!" FROM comms_attachments WHERE entity_type IN ('static/image', 'static/video', 'static/audio')"#,
        r#"SELECT concat_ws(' ', cover_file_id, logo_file_id) AS "text!" FROM forms"#,
    );
    Ok(())
}
