//! Whether any table still names a stored file.
//!
//! The columns are read from the database's catalog, not from a list here: a
//! file is erased for good, and a new column must not be able to go unnoticed.

use std::collections::HashMap;

use rootcause::Report;
use sqlx::{PgPool, QueryBuilder};
use uuid::Uuid;

use super::super::stored_file_uses::drop_named;
use crate::domain::Bounds;

/// Tables that record stored bytes or this job's own work, and show no file.
const NOT_USES: [&str; 3] = [
    "comms_removed_files",
    "rox_drive_s3_pointers",
    "storage_object_providers",
];

/// Remove every file that a table names from `files`. `false` when the run's
/// time was up first, so what is left was not looked for everywhere.
///
/// All tables are read in one snapshot: something moved from one table to
/// another meanwhile is still seen.
#[tracing::instrument(name = "data_cleanup.search_tables", skip_all, fields(candidates = files.len(), unused = tracing::field::Empty), err)]
pub(super) async fn drop_named_in_tables<T>(
    pool: &PgPool,
    bounds: &Bounds,
    files: &mut HashMap<Uuid, T>,
) -> Result<bool, Report> {
    let mut tx = pool
        .begin_with("BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        .await?;
    let not_uses = NOT_USES.map(str::to_owned);
    // A cursor for each table, the smallest first: the large ones are read
    // only while a file is left to look for.
    let cursors = sqlx::query_scalar!(
        r#"SELECT format(
               'DECLARE stored_text NO SCROLL CURSOR FOR SELECT concat_ws('' '', VARIADIC ARRAY[%s]) FROM %I.%I',
               string_agg(format('%I::text', a.attname), ', ' ORDER BY a.attnum),
               n.nspname, c.relname
           ) AS "cursor!"
           FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
           JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
           JOIN pg_type t ON t.oid = a.atttypid
           JOIN pg_type item ON item.oid = CASE
               WHEN t.typcategory = 'A' THEN t.typelem
               WHEN t.typtype = 'd' THEN t.typbasetype
               ELSE t.oid
           END
           WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> ALL($1)
             AND (item.typcategory = 'S' OR item.typtype = 'c'
                  OR item.typname IN ('uuid', 'json', 'jsonb', 'xml'))
           GROUP BY n.nspname, c.relname, c.oid
           ORDER BY pg_table_size(c.oid), c.relname"#,
        &not_uses
    )
    .fetch_all(&mut *tx)
    .await?;
    for cursor in cursors {
        if files.is_empty() {
            break;
        }
        QueryBuilder::<sqlx::Postgres>::new(cursor)
            .build()
            .execute(&mut *tx)
            .await?;
        while !files.is_empty() {
            if bounds.out_of_time() {
                return Ok(false);
            }
            #[expect(
                clippy::disallowed_methods,
                reason = "a macro can't check a cursor that exists only at run time"
            )]
            let texts: Vec<String> = sqlx::query_scalar("FETCH 100 FROM stored_text")
                .fetch_all(&mut *tx)
                .await?;
            if texts.is_empty() {
                break;
            }
            texts.iter().for_each(|text| drop_named(files, text));
        }
        QueryBuilder::<sqlx::Postgres>::new("CLOSE stored_text")
            .build()
            .execute(&mut *tx)
            .await?;
    }
    tracing::Span::current().record("unused", files.len());
    Ok(true)
}
