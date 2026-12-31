use super::message::{S3EventKind::*, *};
use super::s3_create;
use crate::service::dynamodb::client::DynamodbClient;
use crate::service::s3::client::S3Client;
use anyhow::Result;
use aws_sdk_sqs::types::Message;
use serde_json::from_str;
use std::sync::Arc;

#[tracing::instrument(skip(metadata_client, storage_client))]
pub async fn handle_s3_message(
    message: Message,
    metadata_client: DynamodbClient,
    storage_client: Arc<S3Client>,
) -> Result<()> {
    tracing::debug!("processing sqs message {:?}", message);
    // A message that can't be read never will be, such as the test event S3
    // sends when notifications are configured: drop it, don't retry it.
    let Some(text) = message.body else {
        tracing::warn!("S3 event message has no body");
        return Ok(());
    };
    let body: S3EventNotification = match from_str(text.as_str()) {
        Ok(body) => body,
        Err(err) => {
            tracing::error!(error=?err, "failed to deserialize sqs message");
            return Ok(());
        }
    };
    handle_s3_events(body, metadata_client, storage_client).await
}

#[tracing::instrument(skip(metadata_client, storage_client))]
async fn handle_s3_events(
    event: S3EventNotification,
    metadata_client: DynamodbClient,
    storage_client: Arc<S3Client>,
) -> Result<()> {
    for event in event.records {
        match event.event_kind {
            ObjectCreatedAll
            | ObjectCreatedCompleteMultipartUpload
            | ObjectCreatedPut
            | ObjectCreatedCopy
            | ObjectCreatedPost => {
                s3_create::handle_s3_create(event, metadata_client.clone(), storage_client.clone())
                    .await
                    .inspect_err(
                        |err| tracing::error!(error=?err, "failed to handle S3::CreateObject:*"),
                    )?;
            }
            _ => {}
        }
    }
    Ok(())
}
