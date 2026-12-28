//! Documents in trash. The storage service's delete worker erases them with
//! their files, so this job publishes their purge events and queues them.

#[cfg(test)]
mod test;

use chrono::{DateTime, Utc};
use documents_core::events::{DocumentMacroEvent, DocumentPurgedMetadata};
use futures::future::join_all;
use rootcause::{Report, prelude::IntoRootcause as _};
use rox_db_client::document::get_all_documents::get_documents_to_delete;
use rox_event_broker_core::RoxEventBroker;
use sqlx::PgPool;

use super::deliver;
use crate::domain::{Bounds, Candidate, Due, Erased};

/// The most messages the queue takes at once.
const QUEUE_BATCH: usize = 10;

/// The documents that may be erased now.
pub async fn due(pool: &PgPool, bounds: &Bounds) -> Result<Due, Report> {
    let cutoff = bounds.trash_cutoff().naive_utc();
    let count = sqlx::query_scalar!(
        r#"SELECT count(*) AS "count!" FROM "Document"
           WHERE "deletedAt" IS NOT NULL AND "deletedAt" <= $1"#,
        cutoff
    )
    .fetch_one(pool)
    .await?;
    let oldest = get_documents_to_delete(pool, &cutoff, None, i64::from(bounds.list))
        .await
        .into_rootcause()?;
    Ok(Due {
        count: count.unsigned_abs(),
        held: 0,
        oldest: oldest
            .into_iter()
            .map(|document| Candidate {
                id: document.id,
                since: Some(document.deleted_at.and_utc()),
            })
            .collect(),
    })
}

/// Queues deletes that hold only while the document stays in trash.
pub trait TrashedDocumentQueue: Sync {
    /// Queue one batch.
    fn enqueue(
        &self,
        document_ids: Vec<String>,
        trashed_before: DateTime<Utc>,
    ) -> impl Future<Output = Result<(), Report>> + Send;
}

impl TrashedDocumentQueue for sqs_client::SQS {
    async fn enqueue(
        &self,
        document_ids: Vec<String>,
        trashed_before: DateTime<Utc>,
    ) -> Result<(), Report> {
        self.bulk_enqueue_trashed_document_delete(document_ids, trashed_before)
            .await
            .into_rootcause()
    }
}

/// Queue the oldest expired documents, a queue batch at a time. A document is
/// queued only once its purge event is delivered; whatever fails stays in
/// trash for the next run.
#[tracing::instrument(name = "data_cleanup.documents", skip_all, err)]
pub async fn erase<B: RoxEventBroker, Q: TrashedDocumentQueue>(
    pool: &PgPool,
    event_broker: &B,
    queue: &Q,
    bounds: &Bounds,
) -> Result<Erased, Report> {
    let cutoff = bounds.trash_cutoff();
    let expired = get_documents_to_delete(pool, &cutoff.naive_utc(), None, i64::from(bounds.limit))
        .await
        .into_rootcause()?;
    let mut run = Erased::default();
    for batch in expired.chunks(QUEUE_BATCH) {
        if bounds.out_of_time() {
            break;
        }
        let deliveries = join_all(batch.iter().map(|document| async {
            let event = DocumentMacroEvent::purged(
                document.id.clone(),
                DocumentPurgedMetadata {
                    document_id: document.id.clone(),
                },
            );
            (&document.id, deliver(event_broker, &event).await)
        }))
        .await;

        let mut delivered = Vec::with_capacity(batch.len());
        for (document_id, delivery) in deliveries {
            match delivery {
                Ok(()) => delivered.push(document_id.clone()),
                Err(error) => {
                    tracing::error!(%document_id, error = ?error, "a document's purge event failed");
                    run.failed.push(document_id.clone());
                }
            }
        }
        if delivered.is_empty() {
            continue;
        }
        match queue.enqueue(delivered.clone(), cutoff).await {
            Ok(()) => run.queued += delivered.len() as u64,
            Err(error) => {
                tracing::error!(error = ?error, "documents could not be queued");
                run.failed.extend(delivered);
            }
        }
    }
    Ok(run)
}
