//! Folders and projects in trash. Deleting one deletes its child projects by
//! foreign key, so a project goes only once it has none: children first, and a
//! parent of anything not expired stays.

#[cfg(test)]
mod test;

use chrono::{DateTime, Utc};
use folder_core::events::{ProjectMacroEvent, ProjectPermanentlyDeletedMetadata};
use model_owner::Owner;
use rootcause::prelude::{IntoRootcause as _, Report, ResultExt as _};
use rootcause::report;
use rox_db_client::projects::delete::delete_projects_bulk_tsx;
use rox_event_broker_core::RoxEventBroker;
use sqlx::PgPool;

use super::deliver;
use crate::domain::{Bounds, Candidate, Due, Erased};

/// Childless projects read together.
const LEAF_BATCH: u64 = 100;

/// The expired projects, and how many of them something unexpired holds.
pub async fn due(pool: &PgPool, bounds: &Bounds) -> Result<Due, Report> {
    let cutoff = bounds.trash_cutoff().naive_utc();
    let rows = sqlx::query!(
        r#"WITH RECURSIVE holding AS (
               SELECT "parentId" AS id FROM "Project"
               WHERE "parentId" IS NOT NULL
                 AND ("deletedAt" IS NULL OR "deletedAt" > $1)
               UNION
               SELECT p."parentId" FROM "Project" p
               JOIN holding h ON p.id = h.id
               WHERE p."parentId" IS NOT NULL
           )
           SELECT p.id, p."deletedAt" AS "deleted_at!",
                  h.id IS NOT NULL AS "held!",
                  count(*) OVER () AS "total!", count(h.id) OVER () AS "held_total!"
           FROM "Project" p LEFT JOIN holding h ON h.id = p.id
           WHERE p."deletedAt" IS NOT NULL AND p."deletedAt" <= $1
           ORDER BY h.id IS NOT NULL, p."deletedAt", p.id
           LIMIT GREATEST($2::bigint, 1)"#,
        cutoff,
        i64::from(bounds.list)
    )
    .fetch_all(pool)
    .await?;

    // Every row carries the totals, so one row is read even for an empty list.
    let (total, held) = rows
        .first()
        .map_or((0, 0), |row| (row.total, row.held_total));
    Ok(Due {
        count: (total - held).unsigned_abs(),
        held: held.unsigned_abs(),
        oldest: rows
            .into_iter()
            .filter(|row| !row.held)
            .take(bounds.list as usize)
            .map(|row| Candidate {
                id: row.id,
                since: Some(row.deleted_at.and_utc()),
            })
            .collect(),
    })
}

/// Erase expired projects from the bottom of each tree up, each in its own
/// transaction.
#[tracing::instrument(name = "data_cleanup.projects", skip_all, err)]
pub async fn erase<B: RoxEventBroker>(
    pool: &PgPool,
    event_broker: &B,
    bounds: &Bounds,
) -> Result<Erased, Report> {
    let cutoff = bounds.trash_cutoff();
    let mut run = Erased::default();
    // Tried and still there: failed, or restored since. Not tried again.
    let mut tried: Vec<String> = Vec::new();
    loop {
        let left = u64::from(bounds.limit).saturating_sub(run.erased + tried.len() as u64);
        // Erasing these leaves makes leaves of their parents, for the next round.
        let leaves = leaves(pool, cutoff, &tried, LEAF_BATCH.min(left)).await?;
        if leaves.is_empty() {
            return Ok(run);
        }
        for project_id in leaves {
            if bounds.out_of_time() {
                return Ok(run);
            }
            match erase_one(pool, event_broker, &project_id, cutoff).await {
                Ok(true) => run.erased += 1,
                Ok(false) => {
                    tracing::info!(project_id = %project_id, "project left the trash, keeping it");
                    tried.push(project_id);
                }
                Err(error) => {
                    tracing::error!(project_id = %project_id, error = ?error, "a project could not be erased");
                    run.failed.push(project_id.clone());
                    tried.push(project_id);
                }
            }
        }
    }
}

async fn leaves(
    pool: &PgPool,
    cutoff: DateTime<Utc>,
    tried: &[String],
    limit: u64,
) -> Result<Vec<String>, Report> {
    Ok(sqlx::query_scalar!(
        r#"SELECT p.id FROM "Project" p
           WHERE p."deletedAt" IS NOT NULL AND p."deletedAt" <= $1
             AND p.id <> ALL($2)
             AND NOT EXISTS (SELECT 1 FROM "Project" child WHERE child."parentId" = p.id)
           ORDER BY p."deletedAt", p.id LIMIT $3"#,
        cutoff.naive_utc(),
        tried,
        limit.cast_signed()
    )
    .fetch_all(pool)
    .await?)
}

/// The row lock also blocks a new child: its foreign key locks the parent.
async fn erase_one<B: RoxEventBroker>(
    pool: &PgPool,
    event_broker: &B,
    project_id: &str,
    cutoff: DateTime<Utc>,
) -> Result<bool, Report> {
    // `delete_projects_bulk_tsx` panics on an id that is no UUID.
    rox_uuid::string_to_uuid(project_id)
        .into_rootcause()
        .context("the project's id is no UUID")?;

    let mut transaction = pool.begin().await?;
    let Some(owner) = sqlx::query_scalar!(
        r#"SELECT "userId" FROM "Project" WHERE id = $1 AND "deletedAt" <= $2 FOR UPDATE"#,
        project_id,
        cutoff.naive_utc()
    )
    .fetch_optional(transaction.as_mut())
    .await?
    else {
        return Ok(false);
    };
    let has_child = sqlx::query_scalar!(
        r#"SELECT EXISTS (SELECT 1 FROM "Project" WHERE "parentId" = $1) AS "exists!""#,
        project_id
    )
    .fetch_one(transaction.as_mut())
    .await?;
    if has_child {
        return Ok(false);
    }

    delete_projects_bulk_tsx(&mut transaction, &[project_id.to_string()])
        .await
        .into_rootcause()?;
    let purged = ProjectPermanentlyDeletedMetadata {
        project_id: project_id.to_string(),
        // The parse error quotes the owner, which can be an email.
        owner: Owner::from_principal_str(&owner)
            .map_err(|_| report!("the project's owner is unreadable"))?,
        actor_user_id: None,
        parent_project_id: None,
        purged_project_ids: vec![project_id.to_string()],
        purged_document_ids: Vec::new(),
        purged_chat_ids: Vec::new(),
    };
    deliver(
        event_broker,
        &ProjectMacroEvent::permanently_deleted(project_id.to_string(), purged),
    )
    .await?;
    transaction.commit().await?;
    Ok(true)
}
