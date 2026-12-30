//! The rows a clean-up reads, retires and forgets.

use email_sfs_mappings_core::{StoredMapping, copy_source};
use sqlx::PgPool;

#[tracing::instrument(skip_all, err)]
pub(crate) async fn page(
    pool: &PgPool,
    after: &str,
    limit: u32,
) -> Result<Vec<StoredMapping>, sqlx::Error> {
    sqlx::query_as!(
        StoredMapping,
        "SELECT source, destination, created_at FROM email_sfs_mappings
         WHERE source > $1 ORDER BY source LIMIT $2",
        after,
        i64::from(limit)
    )
    .fetch_all(pool)
    .await
}

#[tracing::instrument(skip_all, err)]
pub(crate) async fn retire(pool: &PgPool, mapping: &StoredMapping) -> Result<bool, sqlx::Error> {
    let retired = sqlx::query!(
        "WITH retired AS (
             DELETE FROM email_sfs_mappings WHERE source = $1 AND destination = $2
             RETURNING destination
         )
         INSERT INTO email_sfs_mappings (source, destination)
         SELECT $3, destination FROM retired
         ON CONFLICT (source) DO UPDATE SET created_at = now()",
        mapping.source,
        mapping.destination,
        copy_source(&mapping.destination)
    )
    .execute(pool)
    .await?;
    Ok(retired.rows_affected() > 0)
}

#[tracing::instrument(skip_all, err)]
pub(crate) async fn forget(pool: &PgPool, copy: &StoredMapping) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "DELETE FROM email_sfs_mappings WHERE source = $1 AND destination = $2",
        copy.source,
        copy.destination
    )
    .execute(pool)
    .await?;
    Ok(())
}
