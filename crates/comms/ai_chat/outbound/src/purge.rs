//! The permanent deletion of a chat whose time in trash is over.

/// Deletes a chat and what is filed under it inside the caller's transaction.
pub async fn purge_chat_in(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    chat_id: &str,
) -> anyhow::Result<()> {
    sqlx::query!(
        r#"
        DELETE FROM "Pin" WHERE "pinnedItemId" = $1 AND "pinnedItemType" = $2
        "#,
        chat_id,
        "chat",
    )
    .execute(transaction.as_mut())
    .await?;

    sqlx::query!(
        r#"
        DELETE FROM "UserHistory" WHERE "itemId" = $1 AND "itemType" = $2
        "#,
        chat_id,
        "chat",
    )
    .execute(transaction.as_mut())
    .await?;

    let share_permission: Option<String> = sqlx::query!(
        r#"
            SELECT "sharePermissionId" as share_permission_id
            FROM "ChatPermission"
            WHERE "chatId"=$1"#,
        chat_id
    )
    .map(|row| row.share_permission_id)
    .fetch_optional(transaction.as_mut())
    .await?;

    if let Some(share_permission) = share_permission {
        sqlx::query!(
            r#"
            DELETE FROM "SharePermission" WHERE id = $1"#,
            share_permission
        )
        .execute(transaction.as_mut())
        .await?;
    }

    let chat_uuid = rox_uuid::string_to_uuid(chat_id)?;
    sqlx::query!(
        r#"
        DELETE FROM "entity_access"
        WHERE "entity_id" = $1 AND "entity_type" = $2
        "#,
        chat_uuid,
        "chat",
    )
    .execute(transaction.as_mut())
    .await?;

    sqlx::query!(
        r#"
        DELETE FROM "Chat"
        WHERE id = $1"#,
        chat_id
    )
    .execute(transaction.as_mut())
    .await?;

    entity_registry_db_utils::delete_entity(transaction, chat_uuid).await?;

    Ok(())
}
