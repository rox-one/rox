use rox_db_migrator::ROX_DB_MIGRATIONS;
use sqlx::{ConnectOptions, PgPool};

use super::*;

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_preview_session_refuses_writes(pool: PgPool) -> Result<(), Report> {
    let url = pool.connect_options().to_url_lossy().to_string();

    let preview = connect(options(&url, Mode::Preview)?).await?;
    let refused = sqlx::query(r#"DELETE FROM "Chat""#).execute(&preview).await;
    assert!(
        refused.is_err_and(|error| error.to_string().contains("read-only transaction")),
        "a preview must not be able to erase"
    );

    let erase = connect(options(&url, Mode::Erase)?).await?;
    sqlx::query(r#"DELETE FROM "Chat""#).execute(&erase).await?;
    Ok(())
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn only_one_run_holds_the_lock(pool: PgPool) -> Result<(), Report> {
    let mut first = pool.acquire().await?;
    let mut second = pool.acquire().await?;
    assert!(lock_run(&mut first).await?);
    assert!(!lock_run(&mut second).await?);

    first.close().await?;
    // Waits for the closed session's lock to go.
    tokio::time::timeout(
        std::time::Duration::from_secs(10),
        sqlx::query("SELECT pg_advisory_lock($1)")
            .bind(RUN_LOCK)
            .execute(&mut *second),
    )
    .await
    .expect("the lock should be free once its session is gone")?;
    Ok(())
}
