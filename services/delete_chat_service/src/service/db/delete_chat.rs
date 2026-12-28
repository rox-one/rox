pub async fn delete_chat(db: sqlx::PgPool, chat_id: &str) -> anyhow::Result<()> {
    let mut transaction = db.begin().await?;
    ai_chat_outbound::purge::purge_chat_in(&mut transaction, chat_id).await?;
    transaction.commit().await?;

    Ok(())
}

#[cfg(test)]
mod test;
