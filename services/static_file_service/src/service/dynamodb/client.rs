use super::delete_item::{begin_delete, cancel_delete, delete_item};
use super::get_item;
use super::mark_uploaded;
use super::model::{DeleteError, MetadataObject, PutMetadataError, UploadReservationLimits};
use super::put_item;
use anyhow::{Context, Result, format_err};
use aws_sdk_dynamodb::Client;
use aws_sdk_dynamodb::types::AttributeValue;
use serde_dynamo::{Item, from_item, to_item};
use std::collections::HashMap;

#[derive(Debug, Clone)]
pub struct DynamodbClient {
    table: String,
    client: Client,
}

impl DynamodbClient {
    /// Create a new DynamodbClient with the given AWS config and table name.
    pub fn new(aws_config: &rox_aws_config::SdkConfig, table: String) -> Self {
        let client = Client::new(aws_config);
        DynamodbClient { client, table }
    }

    #[tracing::instrument(skip(self))]
    pub async fn put_metadata(
        &self,
        metadata: &MetadataObject,
        limits: UploadReservationLimits,
    ) -> Result<(), PutMetadataError> {
        let item: Item = to_item(metadata).context("failed to convert metadata object")?;
        let Some(reserved_bytes) = metadata.quota_bytes() else {
            put_item::put_item(&self.client, &self.table, item).await?;
            return Ok(());
        };
        put_item::put_item_with_reservation(
            &self.client,
            &self.table,
            item,
            &metadata.owner_id,
            reserved_bytes,
            limits,
            chrono::Utc::now().timestamp(),
        )
        .await
    }

    #[tracing::instrument(skip(self))]
    pub async fn get_metadata(&self, id: &str) -> Result<Option<MetadataObject>> {
        let record = get_item::get_metadata_by_id(&self.client, &self.table, id).await?;
        if let Some(data) = record {
            from_item(data)
                .map_err(|e| format_err!("failed to deserialize metadata: {}", e))
                .map(Some)
        } else {
            Ok(None)
        }
    }

    #[tracing::instrument(skip(self))]
    pub async fn delete_metadata(&self, metadata: &MetadataObject) -> Result<(), DeleteError> {
        delete_item(&self.client, &self.table, metadata).await
    }

    #[tracing::instrument(skip(self))]
    pub async fn begin_delete(&self, id: &str) -> Result<(), DeleteError> {
        begin_delete(&self.client, &self.table, id).await
    }

    #[tracing::instrument(skip(self))]
    pub async fn cancel_delete(&self, id: &str) -> Result<(), DeleteError> {
        cancel_delete(&self.client, &self.table, id).await
    }

    #[tracing::instrument(skip(self))]
    pub async fn update_last_accessed(&self, id: &str) -> Result<Option<()>> {
        Ok(None)
    }

    #[tracing::instrument(skip(self))]
    pub async fn mark_uploaded(
        &self,
        id: &str,
        key: &str,
        size: u64,
        version_id: &str,
    ) -> Result<bool> {
        mark_uploaded::mark_uploaded(&self.client, &self.table, id, key, size, version_id).await
    }

    #[tracing::instrument(skip(self), fields(count = file_ids.len()), err)]
    pub async fn bulk_get_metadata(
        &self,
        file_ids: &[String],
    ) -> Result<HashMap<String, MetadataObject>> {
        if file_ids.is_empty() {
            return Ok(HashMap::new());
        }

        // DynamoDB batch_get_item has a limit of 100 items
        let chunk_size = 100;
        let mut all_results = HashMap::new();

        for chunk in file_ids.chunks(chunk_size) {
            let mut keys = Vec::new();
            for file_id in chunk {
                let mut key = HashMap::new();
                key.insert("file_id".to_string(), AttributeValue::S(file_id.clone()));
                keys.push(key);
            }

            let request_items = {
                let mut request_items = HashMap::new();
                request_items.insert(
                    self.table.clone(),
                    aws_sdk_dynamodb::types::KeysAndAttributes::builder()
                        .set_keys(Some(keys))
                        .build()?,
                );
                request_items
            };

            let response = self
                .client
                .batch_get_item()
                .set_request_items(Some(request_items))
                .send()
                .await?;

            if let Some(responses) = response.responses()
                && let Some(items) = responses.get(&self.table)
            {
                for item in items {
                    let metadata: MetadataObject =
                        from_item(item.clone()).context("failed to deserialize metadata")?;
                    all_results.insert(metadata.file_id.clone(), metadata);
                }
            }
        }

        Ok(all_results)
    }

    #[tracing::instrument(skip_all, fields(count = metadata.len()))]
    pub async fn bulk_delete_metadata(
        &self,
        metadata: &[&MetadataObject],
    ) -> Vec<Result<(), DeleteError>> {
        if metadata.is_empty() {
            return Vec::new();
        }
        let mut results = Vec::with_capacity(metadata.len());
        for item in metadata {
            results.push(delete_item(&self.client, &self.table, item).await);
        }
        results
    }
}
