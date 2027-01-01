use super::model::{DeleteError, MetadataObject};
use super::put_item::quota_key;
use super::transaction::{self, TransactionError};
use aws_sdk_dynamodb::Client;
use aws_sdk_dynamodb::error::ProvideErrorMetadata as _;
use aws_sdk_dynamodb::types::{AttributeValue, Delete, TransactWriteItem, Update};

pub async fn begin_delete(client: &Client, table: &str, id: &str) -> Result<(), DeleteError> {
    match client
        .update_item()
        .table_name(table)
        .key("file_id", AttributeValue::S(id.to_owned()))
        .update_expression("SET is_deleting = :true")
        .condition_expression(
            "attribute_exists(file_id) AND \
             (attribute_not_exists(is_deleting) OR is_deleting = :false)",
        )
        .expression_attribute_values(":true", AttributeValue::Bool(true))
        .expression_attribute_values(":false", AttributeValue::Bool(false))
        .send()
        .await
    {
        Ok(_) => Ok(()),
        Err(error)
            if error.as_service_error().and_then(|error| error.code())
                == Some("ConditionalCheckFailedException") =>
        {
            Err(DeleteError::NotFound(id.to_owned()))
        }
        Err(error) => Err(DeleteError::Other(error.to_string())),
    }
}

pub async fn cancel_delete(client: &Client, table: &str, id: &str) -> Result<(), DeleteError> {
    client
        .update_item()
        .table_name(table)
        .key("file_id", AttributeValue::S(id.to_owned()))
        .update_expression("SET is_deleting = :false")
        .condition_expression("attribute_exists(file_id) AND is_deleting = :true")
        .expression_attribute_values(":true", AttributeValue::Bool(true))
        .expression_attribute_values(":false", AttributeValue::Bool(false))
        .send()
        .await
        .map(|_| ())
        .map_err(|error| DeleteError::Other(error.to_string()))
}

/// Position of the file's row in the transaction that deletes it.
const METADATA_ITEM: usize = 0;

/// Deletes the file's row and gives its bytes back to the owner's quota, when
/// it holds any of it.
pub async fn delete_item(
    client: &Client,
    table: &str,
    metadata: &MetadataObject,
) -> Result<(), DeleteError> {
    let Some(reserved_bytes) = metadata.quota_bytes() else {
        return delete_row(client, table, &metadata.file_id).await;
    };

    let delete = Delete::builder()
        .table_name(table)
        .key("file_id", AttributeValue::S(metadata.file_id.to_string()))
        .condition_expression("attribute_exists(file_id) AND is_deleting = :true")
        .expression_attribute_values(":true", AttributeValue::Bool(true))
        .build()
        .map_err(|error| DeleteError::Other(error.to_string()))?;
    let quota = Update::builder()
        .table_name(table)
        .key("file_id", AttributeValue::S(quota_key(&metadata.owner_id)))
        .update_expression("SET #storage = #storage - :bytes, #objects = #objects - :one")
        .condition_expression("#storage >= :bytes AND #objects >= :one")
        .expression_attribute_names("#storage", "storage_bytes")
        .expression_attribute_names("#objects", "object_count")
        .expression_attribute_values(":bytes", AttributeValue::N(reserved_bytes.to_string()))
        .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
        .build()
        .map_err(|error| DeleteError::Other(error.to_string()))?;

    let items = vec![
        TransactWriteItem::builder().delete(delete).build(),
        TransactWriteItem::builder().update(quota).build(),
    ];
    match transaction::write(client, items).await {
        Ok(()) => Ok(()),
        Err(TransactionError::ConditionsFailed(items)) if items.contains(&METADATA_ITEM) => {
            Err(DeleteError::NotFound(metadata.file_id.to_string()))
        }
        Err(TransactionError::ConditionsFailed(_)) => {
            // The stored object is already gone: a quota row that lost count
            // must not keep its file listed forever.
            tracing::error!(file_id = %metadata.file_id, "the owner's quota holds less than the file");
            delete_row(client, table, &metadata.file_id).await
        }
        Err(TransactionError::Other(error)) => Err(DeleteError::Other(format!("{error:#}"))),
    }
}

async fn delete_row(client: &Client, table: &str, id: &str) -> Result<(), DeleteError> {
    match client
        .delete_item()
        .table_name(table)
        .key("file_id", AttributeValue::S(id.to_owned()))
        .condition_expression("attribute_exists(file_id) AND is_deleting = :true")
        .expression_attribute_values(":true", AttributeValue::Bool(true))
        .send()
        .await
    {
        Ok(_) => Ok(()),
        Err(error)
            if error.as_service_error().and_then(|error| error.code())
                == Some("ConditionalCheckFailedException") =>
        {
            Err(DeleteError::NotFound(id.to_owned()))
        }
        Err(error) => Err(DeleteError::Other(error.to_string())),
    }
}
