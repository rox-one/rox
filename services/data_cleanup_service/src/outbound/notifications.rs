//! Notifications past their 30 days. The notification domain owns the policy;
//! this only adds the run's limit.

#[cfg(test)]
mod test;

use std::{
    num::NonZeroU16,
    sync::atomic::{AtomicU64, Ordering},
    time::Instant,
};

use chrono::{DateTime, NaiveDateTime, Utc};
use notification_core::retention::{
    NotificationRetentionRepository, NotificationRetentionService, RETENTION, RetentionBatch,
    RetentionMode, RetentionPreview, RetentionStop,
};
use rootcause::Report;
use sqlx::PgPool;

use crate::domain::{Bounds, Candidate, Due, Erased};

/// The notifications that may be erased now.
pub async fn due(pool: &PgPool, bounds: &Bounds) -> Result<Due, Report> {
    let cutoff = (bounds.now - RETENTION).naive_utc();
    let count = sqlx::query_scalar!(
        r#"SELECT count(*) AS "count!" FROM notification WHERE created_at < $1"#,
        cutoff
    )
    .fetch_one(pool)
    .await?;
    let oldest = sqlx::query!(
        r#"SELECT id, created_at FROM notification
           WHERE created_at < $1 ORDER BY created_at, id LIMIT $2"#,
        cutoff,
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
                since: Some(row.created_at.and_utc()),
            })
            .collect(),
    })
}

/// Stops the sweep once `left` notifications are gone.
struct Limited<R> {
    repository: R,
    left: AtomicU64,
}

impl<R: NotificationRetentionRepository> NotificationRetentionRepository for Limited<R> {
    async fn current_time(&self) -> Result<DateTime<Utc>, Report> {
        self.repository.current_time().await
    }

    async fn preview(
        &self,
        cutoff: NaiveDateTime,
        limit: NonZeroU16,
    ) -> Result<RetentionPreview, Report> {
        self.repository.preview(cutoff, limit).await
    }

    async fn delete_batch(
        &self,
        cutoff: NaiveDateTime,
        limit: NonZeroU16,
    ) -> Result<RetentionBatch, Report> {
        let left = u16::try_from(self.left.load(Ordering::Relaxed)).unwrap_or(u16::MAX);
        let Some(left) = NonZeroU16::new(left) else {
            return Ok(RetentionBatch::Deleted(0));
        };
        let batch = self
            .repository
            .delete_batch(cutoff, limit.min(left))
            .await?;
        if let RetentionBatch::Deleted(deleted) = batch {
            self.left.fetch_sub(deleted, Ordering::Relaxed);
        }
        Ok(batch)
    }
}

/// Erase the oldest expired notifications in the domain's small batches.
#[tracing::instrument(name = "data_cleanup.notifications", skip_all, err)]
pub async fn erase<R: NotificationRetentionRepository>(
    repository: R,
    bounds: &Bounds,
) -> Result<Erased, Report> {
    let service = NotificationRetentionService::new(Limited {
        repository,
        left: AtomicU64::new(u64::from(bounds.limit)),
    });
    let budget = bounds.stop_at.saturating_duration_since(Instant::now());
    let report = service.run(RetentionMode::Delete, budget).await?;
    if report.stopped == RetentionStop::Busy {
        tracing::warn!("another notification sweep is running, the rest is left to it");
    }
    Ok(Erased {
        erased: report.deleted,
        ..Erased::default()
    })
}
