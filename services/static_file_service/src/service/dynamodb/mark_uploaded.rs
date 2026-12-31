use anyhow::{Context, Result};
use aws_sdk_dynamodb::{Client, error::ProvideErrorMetadata as _, types::AttributeValue};

pub async fn mark_uploaded(
    client: &Client,
    table: &str,
    id: &str,
    key: &str,
    size: u64,
    version_id: &str,
) -> Result<bool> {
    match client
        .update_item()
        .table_name(table)
        .key("file_id", AttributeValue::S(id.to_owned()))
        .update_expression(
            "SET is_uploaded = :true, uploaded_version_id = \
             if_not_exists(uploaded_version_id, :version)",
        )
        .condition_expression(
            "attribute_exists(file_id) AND \
             (attribute_not_exists(is_deleting) OR is_deleting = :false) AND s3_key = :key AND \
             ((is_uploaded = :false AND \
               (attribute_not_exists(reserved_bytes) OR reserved_bytes = :size)) OR \
              (is_uploaded = :true AND uploaded_version_id = :version) OR \
              (is_uploaded = :true AND attribute_not_exists(reserved_bytes) AND \
               attribute_not_exists(uploaded_version_id)))",
        )
        .expression_attribute_values(":true", AttributeValue::Bool(true))
        .expression_attribute_values(":false", AttributeValue::Bool(false))
        .expression_attribute_values(":key", AttributeValue::S(key.to_owned()))
        .expression_attribute_values(":size", AttributeValue::N(size.to_string()))
        .expression_attribute_values(":version", AttributeValue::S(version_id.to_owned()))
        .send()
        .await
    {
        Ok(_) => Ok(true),
        Err(error)
            if error.as_service_error().and_then(|error| error.code())
                == Some("ConditionalCheckFailedException") =>
        {
            Ok(false)
        }
        Err(error) => Err(error).context("failed to mark file as uploaded"),
    }
}
