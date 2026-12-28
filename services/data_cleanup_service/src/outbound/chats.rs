//! AI chats in trash. Erased here, with the same cleanup as
//! `delete_chat_service`.

#[cfg(test)]
mod test;

use ai_chat_core::events::{ChatMacroEvent, ChatPermanentlyDeletedMetadata};
use ai_chat_outbound::purge::purge_chat_in;
use chrono::{DateTime, Utc};
use rootcause::prelude::{IntoRootcause as _, Report};
use rox_event_broker_core::RoxEventBroker;
use sqlx::PgPool;

use super::deliver;
use crate::domain::{Bounds, Candidate, Due, Erased};

/// The chats that may be erased now.
pub async fn due(pool: &PgPool, bounds: &Bounds) -> Result<Due, Report> {
    let cutoff = bounds.trash_cutoff();
    let count = sqlx::query_scalar!(
        r#"SELECT count(*) AS "count!" FROM "Chat"
           WHERE "deletedAt" IS NOT NULL AND "deletedAt" <= $1"#,
        cutoff.naive_utc()
    )
    .fetch_one(pool)
    .await?;
    Ok(Due {
        count: count.unsigned_abs(),
        held: 0,
        oldest: oldest(pool, cutoff, bounds.list).await?,
    })
}

async fn oldest(
    pool: &PgPool,
    cutoff: DateTime<Utc>,
    limit: u32,
) -> Result<Vec<Candidate>, Report> {
    let rows = sqlx::query!(
        r#"SELECT id, "deletedAt" AS "deleted_at!" FROM "Chat"
           WHERE "deletedAt" IS NOT NULL AND "deletedAt" <= $1
           ORDER BY "deletedAt", id LIMIT $2"#,
        cutoff.naive_utc(),
        i64::from(limit)
    )
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|row| Candidate {
            id: row.id,
            since: Some(row.deleted_at.and_utc()),
        })
        .collect())
}

/// Erase the oldest expired chats, each in its own transaction.
#[tracing::instrument(name = "data_cleanup.chats", skip_all, err)]
pub async fn erase<B: RoxEventBroker>(
    pool: &PgPool,
    event_broker: &B,
    bounds: &Bounds,
) -> Result<Erased, Report> {
    let cutoff = bounds.trash_cutoff();
    let mut run = Erased::default();
    for chat in oldest(pool, cutoff, bounds.limit).await? {
        if bounds.out_of_time() {
            break;
        }
        match erase_one(pool, event_broker, &chat.id, cutoff).await {
            Ok(true) => run.erased += 1,
            Ok(false) => {
                tracing::info!(chat_id = %chat.id, "chat left the trash, keeping it");
            }
            Err(error) => {
                tracing::error!(chat_id = %chat.id, error = ?error, "a chat could not be erased");
                run.failed.push(chat.id);
            }
        }
    }
    Ok(run)
}

/// The row stays locked from the check to the commit, so a restore either
/// comes first and keeps the chat, or finds it gone.
async fn erase_one<B: RoxEventBroker>(
    pool: &PgPool,
    event_broker: &B,
    chat_id: &str,
    cutoff: DateTime<Utc>,
) -> Result<bool, Report> {
    let mut transaction = pool.begin().await?;
    let locked = sqlx::query_scalar!(
        r#"SELECT id FROM "Chat" WHERE id = $1 AND "deletedAt" <= $2 FOR UPDATE"#,
        chat_id,
        cutoff.naive_utc()
    )
    .fetch_optional(transaction.as_mut())
    .await?;
    if locked.is_none() {
        return Ok(false);
    }

    purge_chat_in(&mut transaction, chat_id)
        .await
        .into_rootcause()?;
    deliver(
        event_broker,
        &ChatMacroEvent::permanently_deleted(ChatPermanentlyDeletedMetadata {
            chat_id: chat_id.to_string(),
            actor_user_id: None,
            project_id: None,
        }),
    )
    .await?;
    transaction.commit().await?;
    Ok(true)
}
