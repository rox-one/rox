use anyhow::Context;
use documents_core::ports::editing::EditingWorkerService;
use entity_access_core::models::EntityType;
use messages_core::entity_mentions::EntityMentions as _;
use model_owner::Owner;
use sqs_client::document::enqueue_delete_document::TRASHED_BEFORE_ATTRIBUTE;
use {properties_core::EditReceipt, properties_core::PropertiesService as _};

use super::DeleteDocumentWorkerContext;

#[tracing::instrument(skip(ctx, message), fields(message_id=message.message_id), err)]
pub async fn handle(
    ctx: &DeleteDocumentWorkerContext,
    message: &aws_sdk_sqs::types::Message,
) -> anyhow::Result<()> {
    tracing::debug!("processing delete document message");

    let (document_id, owner) = if let Some(attributes) = message.message_attributes.as_ref() {
        document_and_owner(attributes)?
    } else {
        ctx.worker.cleanup_message(message).await?;
        anyhow::bail!("message attributes not found")
    };

    let trashed_before = message
        .message_attributes
        .as_ref()
        .map(trashed_before)
        .transpose()?
        .flatten();
    if let Some(trashed_before) = trashed_before
        && !still_in_trash(&ctx.db, document_id, trashed_before).await?
    {
        return keep_restored(ctx, message, document_id).await;
    }

    // Resolve task properties while document subtype metadata still exists.
    // A failed cleanup leaves the message and document available for retry.
    complete_after_property_cleanup(
        async {
            ctx.properties_service
                .delete_entity_properties(&document_cleanup_receipt(document_id))
                .await
                .map_err(anyhow::Error::from)
        },
        complete_deletion(ctx, message, document_id, owner, trashed_before),
    )
    .await
}

/// The time a queued document must have been in trash since for its delete to
/// go through, when the sender set one.
pub(super) fn trashed_before(
    attributes: &std::collections::HashMap<String, aws_sdk_sqs::types::MessageAttributeValue>,
) -> anyhow::Result<Option<chrono::DateTime<chrono::Utc>>> {
    attributes
        .get(TRASHED_BEFORE_ATTRIBUTE)
        .map(|value| value.string_value().unwrap_or_default().parse())
        .transpose()
        .context("trashed_before should be an RFC 3339 time")
}

/// Whether the document has been in trash since `trashed_before`. A document
/// that is gone counts, so a repeated message still ends the way it used to.
pub(super) async fn still_in_trash(
    db: &sqlx::PgPool,
    document_id: &str,
    trashed_before: chrono::DateTime<chrono::Utc>,
) -> anyhow::Result<bool> {
    match rox_db_client::document::get_deleted_document_info(db, document_id).await {
        Ok(document) => Ok(document
            .deleted_at
            .is_some_and(|deleted_at| deleted_at <= trashed_before)),
        Err(sqlx::Error::RowNotFound) => Ok(true),
        Err(error) => Err(error).context("unable to check that the document is in trash"),
    }
}

/// Deletes the document's rows if it is in trash since `trashed_before`. The
/// row is locked from the check to the commit, so a restore either comes first
/// and keeps the document, or finds it gone.
pub(super) async fn delete_if_in_trash(
    db: &sqlx::PgPool,
    document_id: &str,
    trashed_before: chrono::DateTime<chrono::Utc>,
) -> anyhow::Result<bool> {
    let mut transaction = db.begin().await?;
    let locked = sqlx::query_scalar!(
        r#"SELECT id FROM "Document" WHERE id = $1 AND "deletedAt" <= $2 FOR UPDATE"#,
        document_id,
        trashed_before.naive_utc()
    )
    .fetch_optional(transaction.as_mut())
    .await?;
    if locked.is_none() {
        return Ok(false);
    }
    rox_db_client::document::delete_document_bulk_tsx(&mut transaction, &[document_id]).await?;
    transaction.commit().await?;
    Ok(true)
}

async fn keep_restored(
    ctx: &DeleteDocumentWorkerContext,
    message: &aws_sdk_sqs::types::Message,
    document_id: &str,
) -> anyhow::Result<()> {
    tracing::info!(document_id=%document_id, "document left the trash while queued, keeping it");
    ctx.worker
        .cleanup_message(message)
        .await
        .context("failed to cleanup message")
}

async fn complete_deletion(
    ctx: &DeleteDocumentWorkerContext,
    message: &aws_sdk_sqs::types::Message,
    document_id: &str,
    mut owner: Option<Owner>,
    trashed_before: Option<chrono::DateTime<chrono::Utc>>,
) -> anyhow::Result<()> {
    // Only need to get and delete document from roxdb if the owner is not present in the message attributes
    if owner.is_none() {
        tracing::info!(document_id=%document_id, "starting delete process for document");

        let document = rox_db_client::document::get_deleted_document_info(&ctx.db, document_id)
            .await
            .inspect_err(
                |e| tracing::error!(error=?e, document_id=%document_id, "unable to get document"),
            )?;

        owner = Some(document.owner.clone());

        tracing::trace!(document_id=%document_id, owner=?owner, file_type=?document.file_type, "retrieved document");

        // Get the sha counts to decrement from the documents bom parts, as
        // Vec<(sha, count)>
        let sha_counts = if document.file_type.as_deref() == Some("docx") {
            let bom_parts =
                rox_db_client::document::get_bom_parts(&ctx.db, &document.document_id).await?;
            count_occurrences(
                bom_parts
                    .into_iter()
                    .map(|bp| bp.sha)
                    .collect::<Vec<String>>(),
            )
        } else {
            Vec::new()
        };

        tracing::trace!(document_id=%document.document_id, "deleting document");
        if let Some(trashed_before) = trashed_before {
            // A restore since the first check keeps the document, and its
            // parts' counts with it.
            if !delete_if_in_trash(&ctx.db, &document.document_id, trashed_before).await? {
                return keep_restored(ctx, message, document_id).await;
            }
            // The rows are gone, so a retry could not come back here. A count
            // left too high only keeps the part.
            if !sha_counts.is_empty()
                && let Err(error) = ctx.redis_client.decrement_counts(&sha_counts).await
            {
                tracing::error!(error=?error, document_id=%document_id, "unable to decrement sha ref count");
            }
        } else {
            if !sha_counts.is_empty() {
                tracing::trace!("decrementing sha ref count");
                ctx.redis_client.decrement_counts(&sha_counts).await?;
            }
            rox_db_client::document::delete_document(&ctx.db, &document.document_id).await?;
        }
        tracing::trace!(document_id=%document.document_id, "deleted document");
    }

    // delete entity mentions where this doc is the source
    let _ = messages_outbound::pg_entity_mentions::PgEntityMentions::new(ctx.db.clone())
        .delete_mentions_by_source(&[document_id.to_string()])
        .await
        .inspect_err(|e| {
            tracing::warn!(error=?e, "could not delete entity mentions for document");
        });

    let owner = owner.context("owner should be some")?;

    // Delete files from s3
    tracing::trace!(owner=%owner, document_id=%document_id, "deleting files from s3");
    ctx.s3_client
        .delete_document(&owner, document_id)
        .await
        .context("failed to delete files from s3")?;
    tracing::trace!(document_id=%document_id, "deleted files from s3");

    // Delete files from sync service
    let _ = ctx
        .sync_service_client
        .delete(document_id)
        .await
        .inspect_err(|e| {
            tracing::trace!(error=?e, "could not delete file from sync service");
        });

    // Delete AI edit traces (they hold full document content)
    let _ = ctx
        .editing_worker_client
        .delete_traces(document_id)
        .await
        .inspect_err(|e| {
            tracing::trace!(error=?e, "could not delete ai edit traces");
        });

    ctx.worker
        .cleanup_message(message)
        .await
        .context("failed to cleanup message")?;

    Ok(())
}

pub(super) fn document_and_owner(
    attributes: &std::collections::HashMap<String, aws_sdk_sqs::types::MessageAttributeValue>,
) -> anyhow::Result<(&str, Option<Owner>)> {
    let document_id = attributes
        .get("document_id")
        .map(|document_id| document_id.string_value().unwrap_or_default())
        .context("document_id should be a message attribute")?;

    // The `user_id` attribute carries the owner principal (`macro|<email>`,
    // `bot|<uuid>`, or a team UUID); it keeps its historical name on the wire.
    let owner = attributes
        .get("user_id")
        .map(|owner| Owner::from_principal_str(owner.string_value().unwrap_or_default()))
        .transpose()
        .context("user_id message attribute should be an owner principal")?;

    Ok((document_id, owner))
}

pub(crate) fn document_cleanup_receipt(document_id: &str) -> EditReceipt {
    EditReceipt::dangerously_assert_internal_user(document_id, EntityType::Document)
}

pub(crate) fn count_occurrences(strings: Vec<String>) -> Vec<(String, i64)> {
    use std::collections::HashMap;

    let mut counts = HashMap::new();

    for string in strings {
        *counts.entry(string).or_insert(0) += 1;
    }

    counts
        .into_iter()
        .map(|(string, count)| (string, count as i64))
        .collect()
}

pub(super) async fn complete_after_property_cleanup(
    cleanup: impl std::future::Future<Output = anyhow::Result<()>>,
    complete: impl std::future::Future<Output = anyhow::Result<()>>,
) -> anyhow::Result<()> {
    cleanup
        .await
        .context("failed to delete entity properties")?;
    complete.await
}
