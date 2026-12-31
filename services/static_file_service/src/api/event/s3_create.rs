use super::message::*;
use crate::service::dynamodb::client::DynamodbClient;
use crate::service::s3::client::S3Client;
use anyhow::{Context, Result};
use std::sync::Arc;

#[tracing::instrument(skip(metadata_client, storage_client))]
pub async fn handle_s3_create(
    event: S3EventRecord,
    metadata_client: DynamodbClient,
    storage_client: Arc<S3Client>,
) -> Result<()> {
    // Skip CloudFront image optimizer keys (e.g. "file/{uuid}/format=webp,width=300")
    if event.s3.object.key.matches('/').count() > 1 {
        return Ok(());
    }

    let key = s3_key::StaticFileKey::from_s3_key(&event.s3.object.key)
        .inspect_err(
            |err| tracing::error!(error=?err, key=%event.s3.object.key, "unexpected s3 key format"),
        )
        .context("failed to parse file_id from s3 key")?;
    let file_id = key.file_id();
    let size =
        u64::try_from(event.s3.object.size).context("uploaded object size is out of range")?;
    let version_id = event.s3.object.version_id.as_deref().unwrap_or("null");
    let accepted = metadata_client
        .mark_uploaded(file_id, &event.s3.object.key, size, version_id)
        .await
        .context("could not mark file uploaded")?;
    if !accepted {
        storage_client
            .delete_object_version(
                &event.s3.object.key,
                event.s3.object.version_id.as_deref(),
            )
            .await
            .context("could not remove an unreserved upload")?;
    }
    Ok(())
}
