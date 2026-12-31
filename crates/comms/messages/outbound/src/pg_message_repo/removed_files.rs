//! Attachments that leave a message, and the uploaded files they showed.
//!
//! The file service doesn't know what shows a file, and another message,
//! document or picture may use the same one. So a message only gives up its
//! rows here and writes down which files it let go of; the `message-files` job
//! of `data_cleanup` erases those that nothing shows any more.

use messages_core::ports::MessageError;
use sqlx::{Postgres, Transaction};
use uuid::Uuid;

use super::database_error;

/// Delete the attachments of `messages` except `kept`, and record their files.
pub(super) async fn remove_attachments_in(
    tx: &mut Transaction<'_, Postgres>,
    messages: &[Uuid],
    kept: &[Uuid],
) -> Result<(), MessageError> {
    // The person a bot answered owns what the bot uploaded for them.
    sqlx::query!(
        r#"WITH removed AS (
               DELETE FROM comms_attachments a USING comms_messages m
               WHERE a.message_id = ANY($1) AND m.id = a.message_id AND NOT (a.id = ANY($2))
               RETURNING a.entity_type, a.entity_id, a.created_at,
                   COALESCE(m.triggered_by_user_id, m.sender_id) AS user_id
           )
           INSERT INTO comms_removed_files (file_id, user_id, attached_at, check_at)
           SELECT CASE WHEN pg_input_is_valid(entity_id, 'uuid') THEN entity_id::uuid END,
               user_id, min(created_at), now() + interval '1 day'
           FROM removed
           WHERE entity_type IN ('static/image', 'static/video', 'static/audio')
             AND pg_input_is_valid(entity_id, 'uuid')
           GROUP BY 1, 2
           ON CONFLICT (file_id, user_id) DO UPDATE
           SET attached_at = LEAST(comms_removed_files.attached_at, EXCLUDED.attached_at),
               check_at = EXCLUDED.check_at"#,
        messages,
        kept,
    )
    .execute(&mut **tx)
    .await
    .map_err(database_error)?;
    Ok(())
}
