use anyhow::Context;
use aws_sdk_s3 as s3;
use aws_sdk_s3::Client;
use aws_sdk_s3::presigning::{PresignedRequest, PresigningConfig};
use std::time::Duration;
use tokio::io::AsyncReadExt as _;

/// Gets a given item from the bucket
#[tracing::instrument(skip(client))]
pub async fn get(client: &s3::Client, bucket: &str, key: &str) -> anyhow::Result<Vec<u8>> {
    let resp = client
        .get_object()
        .bucket(bucket)
        .key(key)
        .send()
        .await
        .context(format!("could not get item {key} from bucket {bucket}"))?;

    let body = resp
        .body
        .collect()
        .await
        .context("could not collect body")?;
    Ok(body.into_bytes().to_vec())
}

/// Gets an item without buffering more than `max_bytes + 1` bytes.
pub async fn get_limited(
    client: &s3::Client,
    bucket: &str,
    key: &str,
    max_bytes: usize,
) -> anyhow::Result<Vec<u8>> {
    let response = client
        .get_object()
        .bucket(bucket)
        .key(key)
        .send()
        .await
        .context("could not get bounded S3 item")?;
    let max_content_length = i64::try_from(max_bytes).context("S3 byte limit exceeds i64")?;
    if response
        .content_length()
        .is_some_and(|length| length > max_content_length)
    {
        anyhow::bail!("S3 object exceeds the byte limit");
    }

    let read_limit = u64::try_from(max_bytes)
        .context("S3 byte limit exceeds u64")?
        .saturating_add(1);
    let mut body = Vec::new();
    response
        .body
        .into_async_read()
        .take(read_limit)
        .read_to_end(&mut body)
        .await
        .context("could not read bounded S3 item")?;
    if body.len() > max_bytes {
        anyhow::bail!("S3 object exceeds the byte limit");
    }

    Ok(body)
}

/// Gets a given item from the bucket, or `None` when the bucket holds no such
/// key. The key names the owner, so neither the span nor the error carries it.
#[tracing::instrument(skip(client, key))]
pub async fn get_if_present(
    client: &s3::Client,
    bucket: &str,
    key: &str,
) -> anyhow::Result<Option<Vec<u8>>> {
    let resp = match client.get_object().bucket(bucket).key(key).send().await {
        Ok(resp) => resp,
        Err(error)
            if error
                .as_service_error()
                .is_some_and(|error| error.is_no_such_key()) =>
        {
            return Ok(None);
        }
        Err(error) => {
            return Err(error).context(format!("could not get an item from bucket {bucket}"));
        }
    };

    let body = resp
        .body
        .collect()
        .await
        .context("could not collect body")?;
    Ok(Some(body.into_bytes().to_vec()))
}

/// Generate a URL for a presigned GET request.
pub async fn get_presigned_url(
    client: &Client,
    bucket: &str,
    object: &str,
    duration_seconds: u64,
) -> anyhow::Result<PresignedRequest> {
    let expires_in = Duration::from_secs(duration_seconds);
    let presigned_request = client
        .get_object()
        .bucket(bucket)
        .key(object)
        .presigned(PresigningConfig::expires_in(expires_in)?)
        .await?;

    Ok(presigned_request)
}
