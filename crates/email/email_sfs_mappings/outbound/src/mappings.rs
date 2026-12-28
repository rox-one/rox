//! Source to static-file URL mappings (`email_sfs_mappings`).

use email_sfs_mappings_core::copy_source;
use sqlx::PgPool;
use std::collections::{HashMap, HashSet};

/// The longest source the primary key's index takes.
const MAX_SOURCE_BYTES: usize = 2000;

/// Fetches a single mapping from source URL to destination URL
#[tracing::instrument(skip_all, err)]
pub(crate) async fn fetch_sfs_mapping(
    pool: &PgPool,
    source: &str,
) -> Result<Option<String>, sqlx::Error> {
    let record = sqlx::query!(
        r#"
        SELECT destination
        FROM email_sfs_mappings
        WHERE source = $1
        "#,
        source
    )
    .fetch_optional(pool)
    .await?;

    Ok(record.map(|r| r.destination))
}

/// Fetches mappings from source URLs to destination URLs
#[tracing::instrument(skip_all, fields(sources = sources.len()), err)]
pub(crate) async fn fetch_sfs_mappings(
    pool: &PgPool,
    sources: &HashSet<String>,
) -> Result<HashMap<String, String>, sqlx::Error> {
    if sources.is_empty() {
        return Ok(HashMap::new());
    }

    // Convert HashSet to Vec for the query
    let sources_vec: Vec<String> = sources.iter().cloned().collect();

    let records = sqlx::query!(
        r#"
        SELECT source, destination
        FROM email_sfs_mappings
        WHERE source = ANY($1)
        "#,
        &sources_vec
    )
    .fetch_all(pool)
    .await?;

    let mappings: HashMap<String, String> = records
        .into_iter()
        .map(|record| (record.source, record.destination))
        .collect();

    Ok(mappings)
}

/// Inserts multiple source to destination URL mappings into the email_sfs_mappings table
#[tracing::instrument(skip_all, fields(mappings = mappings.len()), err)]
pub(crate) async fn insert_sfs_mappings(
    pool: &PgPool,
    mappings: &HashMap<String, String>,
) -> Result<u64, sqlx::Error> {
    if mappings.is_empty() {
        return Ok(0);
    }

    // extremely large urls can't be inserted due to size limits on indexes in postgres.
    let (indexable, too_long): (Vec<_>, Vec<_>) = mappings
        .iter()
        .partition(|(source, _)| source.len() <= MAX_SOURCE_BYTES);
    let (sources, destinations): (Vec<String>, Vec<String>) = indexable
        .into_iter()
        .map(|(source, destination)| (source.clone(), destination.clone()))
        .unzip();

    let result = sqlx::query!(
        r#"
        INSERT INTO email_sfs_mappings (source, destination)
        SELECT * FROM UNNEST($1::text[], $2::text[])
        ON CONFLICT (source) DO NOTHING
        "#,
        &sources,
        &destinations
    )
    .execute(pool)
    .await?;

    // Another upload of the same source was first: this one's file is still
    // in the email that made it.
    let mut copies = sqlx::query_scalar!(
        r#"
        SELECT new.destination AS "destination!"
        FROM UNNEST($1::text[], $2::text[]) AS new(source, destination)
        JOIN email_sfs_mappings kept ON kept.source = new.source
        WHERE kept.destination <> new.destination
        "#,
        &sources,
        &destinations
    )
    .fetch_all(pool)
    .await?;
    copies.extend(
        too_long
            .into_iter()
            .map(|(_, destination)| destination.clone()),
    );
    insert_copies(pool, &copies).await?;

    Ok(result.rows_affected())
}

/// Records stored files that no source leads to.
#[tracing::instrument(skip_all, fields(copies = destinations.len()), err)]
pub(crate) async fn insert_copies(
    pool: &PgPool,
    destinations: &[String],
) -> Result<(), sqlx::Error> {
    if destinations.is_empty() {
        return Ok(());
    }
    let sources: Vec<String> = destinations.iter().map(|url| copy_source(url)).collect();
    sqlx::query!(
        r#"
        INSERT INTO email_sfs_mappings (source, destination)
        SELECT * FROM UNNEST($1::text[], $2::text[])
        ON CONFLICT (source) DO NOTHING
        "#,
        &sources,
        destinations
    )
    .execute(pool)
    .await?;
    Ok(())
}
