//! CRM removals past their time in the CRM Trash.

use std::sync::Arc;

use crm_outbound::crm_trash::CrmTrashPurge;
use rootcause::Report;
use sqlx::PgPool;

use super::EventBroker;
use crate::domain::{Bounds, Candidate, Due, Erased};

/// The removals that may be erased now.
pub async fn due(pool: &PgPool, bounds: &Bounds) -> Result<Due, Report> {
    let count = sqlx::query_scalar!(
        r#"SELECT count(*) AS "count!" FROM crm_record_removals WHERE purge_after <= $1"#,
        bounds.now
    )
    .fetch_one(pool)
    .await?;
    let oldest = sqlx::query!(
        r#"SELECT id, purge_after FROM crm_record_removals
           WHERE purge_after <= $1 ORDER BY purge_after, id LIMIT $2"#,
        bounds.now,
        i64::from(bounds.list)
    )
    .fetch_all(pool)
    .await?;
    Ok(Due {
        count: count.unsigned_abs(),
        held: 0,
        oldest: oldest
            .into_iter()
            .map(|row| Candidate {
                id: row.id.to_string(),
                since: Some(row.purge_after),
            })
            .collect(),
    })
}

/// Erase the oldest expired removals. The second value is `false` when the
/// purge ended early: it logs an unreadable CRM Trash and reports nothing.
#[tracing::instrument(name = "data_cleanup.crm_trash", skip_all, err)]
pub async fn erase(
    pool: &PgPool,
    event_broker: EventBroker,
    bounds: &Bounds,
) -> Result<(Erased, bool), Report> {
    let databases = databases_outbound::wiring::build_service(
        pool.clone(),
        Arc::new(entity_access_core::service::EntityAccessServiceImpl::new(
            entity_access_outbound::PgAccessRepository::new(pool.clone()),
        )),
        databases_outbound::gateway_event_publisher::NoOpTableEventPublisher,
        event_broker,
    );
    let report = CrmTrashPurge::new(pool.clone(), databases)
        .purge_expired(bounds.now, bounds.limit, bounds.stop_at)
        .await;
    let failed = report.failed.len() as u64;
    let finished = report.deadline_reached
        || report.purged + failed >= u64::from(bounds.limit)
        || due(pool, bounds).await?.count <= failed;
    let erased = Erased {
        erased: report.purged,
        queued: 0,
        failed: report.failed.iter().map(ToString::to_string).collect(),
    };
    Ok((erased, finished))
}

#[cfg(test)]
mod test;
