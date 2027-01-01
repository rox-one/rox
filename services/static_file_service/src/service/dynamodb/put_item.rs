use super::model::{PutMetadataError, UploadReservationLimits};
use super::transaction::{self, TransactionError};
use anyhow::{Context, Result};
use aws_sdk_dynamodb::types::{AttributeValue, Put, TransactWriteItem, Update};
use serde_dynamo::Item;

const RATE_WINDOW_SECONDS: i64 = 60;

/// Position of the new file's row in the reservation's transaction.
const METADATA_ITEM: usize = 0;

pub(crate) fn quota_key(owner_id: &str) -> String {
    format!("quota#{owner_id}")
}

fn rate_key(owner_id: &str, window: i64) -> String {
    format!("upload-rate#{owner_id}#{window}")
}

pub async fn put_item_with_reservation(
    client: &aws_sdk_dynamodb::Client,
    table: &str,
    items: Item,
    owner_id: &str,
    reserved_bytes: u64,
    limits: UploadReservationLimits,
    now_epoch_seconds: i64,
) -> Result<(), PutMetadataError> {
    let remaining_bytes = limits
        .storage_bytes
        .checked_sub(reserved_bytes)
        .ok_or(PutMetadataError::LimitExceeded)?;
    let window = now_epoch_seconds.div_euclid(RATE_WINDOW_SECONDS);
    let expires_at = (window + 2) * RATE_WINDOW_SECONDS;

    let metadata = Put::builder()
        .table_name(table)
        .set_item(Some(items.into()))
        .condition_expression("attribute_not_exists(file_id)")
        .build()
        .context("failed to build metadata reservation")?;
    let quota = Update::builder()
        .table_name(table)
        .key("file_id", AttributeValue::S(quota_key(owner_id)))
        .update_expression(
            "SET #storage = if_not_exists(#storage, :zero) + :bytes, \
             #objects = if_not_exists(#objects, :zero) + :one",
        )
        .condition_expression(
            "(attribute_not_exists(#storage) OR #storage <= :remaining) AND \
             (attribute_not_exists(#objects) OR #objects < :max_objects)",
        )
        .expression_attribute_names("#storage", "storage_bytes")
        .expression_attribute_names("#objects", "object_count")
        .expression_attribute_values(":zero", AttributeValue::N("0".to_string()))
        .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
        .expression_attribute_values(":bytes", AttributeValue::N(reserved_bytes.to_string()))
        .expression_attribute_values(":remaining", AttributeValue::N(remaining_bytes.to_string()))
        .expression_attribute_values(
            ":max_objects",
            AttributeValue::N(limits.object_count.to_string()),
        )
        .build()
        .context("failed to build owner quota reservation")?;
    let rate = Update::builder()
        .table_name(table)
        .key("file_id", AttributeValue::S(rate_key(owner_id, window)))
        .update_expression("SET #count = if_not_exists(#count, :zero) + :one, #expires = :expires")
        .condition_expression("attribute_not_exists(#count) OR #count < :max_uploads")
        .expression_attribute_names("#count", "issuance_count")
        .expression_attribute_names("#expires", "expires_at")
        .expression_attribute_values(":zero", AttributeValue::N("0".to_string()))
        .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
        .expression_attribute_values(
            ":max_uploads",
            AttributeValue::N(limits.uploads_per_minute.to_string()),
        )
        .expression_attribute_values(":expires", AttributeValue::N(expires_at.to_string()))
        .build()
        .context("failed to build upload rate reservation")?;

    let transaction = vec![
        TransactWriteItem::builder().put(metadata).build(),
        TransactWriteItem::builder().update(quota).build(),
        TransactWriteItem::builder().update(rate).build(),
    ];

    transaction::write(client, transaction)
        .await
        .map_err(|error| match error {
            TransactionError::ConditionsFailed(items) if items.contains(&METADATA_ITEM) => {
                PutMetadataError::Other(anyhow::anyhow!("the file id is already taken"))
            }
            TransactionError::ConditionsFailed(_) => PutMetadataError::LimitExceeded,
            TransactionError::Other(error) => {
                PutMetadataError::Other(error.context("could not reserve upload in DynamoDB"))
            }
        })
}

pub async fn put_item(client: &aws_sdk_dynamodb::Client, table: &str, items: Item) -> Result<()> {
    client
        .put_item()
        .table_name(table)
        .set_item(Some(items.into()))
        .send()
        .await
        .context("could not put item, dynamodb")?;

    Ok(())
}

#[cfg(feature = "dynamodb_client_test")]
#[cfg(test)]
mod tests {
    use super::*;
    use anyhow::Result;
    use aws_sdk_dynamodb::types::AttributeValue;
    use aws_sdk_dynamodb::{Client, types::TransactWriteItem};
    use serde_dynamo::Item;
    use std::collections::HashMap;
    use tokio;

    const TABLE_NAME: &str = "static-file-metadata-dev";

    // Helper function to create a DynamoDB client for testing
    async fn create_test_client() -> Result<Client> {
        let aws_config = rox_aws_config::get_macro_aws_config().await;
        let client = Client::new(&aws_config);
        Ok(client)
    }

    // Helper function to get the original item state
    async fn get_test_item(
        client: &Client,
        id: &str,
    ) -> Result<Option<HashMap<String, AttributeValue>>> {
        let result = client
            .get_item()
            .table_name(TABLE_NAME)
            .key("id", AttributeValue::S(id.to_string()))
            .send()
            .await
            .context("failed to get original item")?;

        Ok(result.item().cloned())
    }

    #[tokio::test]
    #[ignore = "Dynamodb doesn't exist in CI"]
    async fn test_put_item_with_transaction() -> Result<()> {
        let client = create_test_client().await?;
        let test_id = "test_transaction_id";

        // Store original state
        let original_item = get_test_item(&client, test_id).await?;

        // Create test item
        let mut test_items = HashMap::new();
        test_items.insert("id".to_string(), AttributeValue::S(test_id.to_string()));
        test_items.insert(
            "name".to_string(),
            AttributeValue::S("Test Transaction Item".to_string()),
        );
        test_items.insert("version".to_string(), AttributeValue::N("1".to_string()));

        // Test put_item
        put_item(&client, TABLE_NAME, Item::from(test_items.clone())).await?;

        // Verify item was inserted
        let updated_item = get_test_item(&client, test_id).await?;
        assert!(updated_item.is_some());
        assert_eq!(
            updated_item.unwrap().get("name").unwrap().as_s().unwrap(),
            "Test Transaction Item"
        );

        // Revert changes using transaction
        if let Some(original) = original_item.clone() {
            // If item existed before, restore it
            let put_request = aws_sdk_dynamodb::types::Put::builder()
                .table_name(TABLE_NAME)
                .set_item(Some(original))
                .build()?;

            let revert_transaction = TransactWriteItem::builder().put(put_request).build();

            client
                .transact_write_items()
                .transact_items(revert_transaction)
                .send()
                .await
                .context("failed to revert changes")?;
        } else {
            // If item didn't exist before, delete it
            let delete_request = aws_sdk_dynamodb::types::Delete::builder()
                .table_name(TABLE_NAME)
                .key("id", AttributeValue::S(test_id.to_string()))
                .build()?;

            let revert_transaction = TransactWriteItem::builder().delete(delete_request).build();

            client
                .transact_write_items()
                .transact_items(revert_transaction)
                .send()
                .await
                .context("failed to revert changes")?;
        }

        // Verify revert was successful
        let final_state = get_test_item(&client, test_id).await?;
        assert_eq!(final_state, original_item);

        Ok(())
    }

    #[tokio::test]
    #[ignore = "Dynamodb doesn't exist in CI"]
    async fn test_put_item_idempotency() -> Result<()> {
        let client = create_test_client().await?;
        let test_id = "test_idempotency_id";

        // Store original state
        let original_item = get_test_item(&client, test_id).await?;

        // Create test item
        let mut test_items = HashMap::new();
        test_items.insert("id".to_string(), AttributeValue::S(test_id.to_string()));
        test_items.insert(
            "name".to_string(),
            AttributeValue::S("Test Idempotency".to_string()),
        );
        test_items.insert("version".to_string(), AttributeValue::N("1".to_string()));

        // Put the same item twice
        put_item(&client, TABLE_NAME, Item::from(test_items.clone())).await?;
        put_item(&client, TABLE_NAME, Item::from(test_items.clone())).await?;

        // Verify item state
        let updated_item = get_test_item(&client, test_id).await?;
        assert!(updated_item.is_some());
        assert_eq!(
            updated_item.unwrap().get("name").unwrap().as_s().unwrap(),
            "Test Idempotency"
        );

        // Revert changes
        if let Some(original) = original_item {
            let put_request = aws_sdk_dynamodb::types::Put::builder()
                .table_name(TABLE_NAME)
                .set_item(Some(original))
                .build()?;

            let revert_transaction = TransactWriteItem::builder().put(put_request).build();

            client
                .transact_write_items()
                .transact_items(revert_transaction)
                .send()
                .await
                .context("failed to revert changes")?;
        } else {
            let delete_request = aws_sdk_dynamodb::types::Delete::builder()
                .table_name(TABLE_NAME)
                .key("id", AttributeValue::S(test_id.to_string()))
                .build()?;

            let revert_transaction = TransactWriteItem::builder().delete(delete_request).build();

            client
                .transact_write_items()
                .transact_items(revert_transaction)
                .send()
                .await
                .context("failed to revert changes")?;
        }
        let no_item = get_test_item(&client, test_id).await?;
        assert!(no_item.is_none());
        Ok(())
    }
}
