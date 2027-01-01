use anyhow::Context;
use aws_sdk_s3 as s3;
use aws_sdk_s3::Client;
use aws_sdk_s3::presigning::{PresignedRequest, PresigningConfig};
use std::path::Path;
use std::time::Duration;
use tokio::io::AsyncWriteExt;

use crate::TransferLimitExceeded;

const MAX_INITIAL_BUFFER_BYTES: usize = 1024 * 1024;

fn check_size(current: u64, additional: usize, max_bytes: u64) -> anyhow::Result<u64> {
    let additional = u64::try_from(additional).context("S3 chunk size does not fit in u64")?;
    let attempted = current
        .checked_add(additional)
        .ok_or_else(|| anyhow::Error::new(TransferLimitExceeded::new(u64::MAX, max_bytes)))?;
    if attempted > max_bytes {
        return Err(TransferLimitExceeded::new(attempted, max_bytes).into());
    }
    Ok(attempted)
}

fn check_declared_size(content_length: Option<i64>, max_bytes: u64) -> anyhow::Result<usize> {
    let Some(content_length) = content_length else {
        return Ok(0);
    };
    let content_length = u64::try_from(content_length).context("negative S3 content length")?;
    if content_length > max_bytes {
        return Err(TransferLimitExceeded::new(content_length, max_bytes).into());
    }
    Ok(usize::try_from(content_length)
        .unwrap_or(MAX_INITIAL_BUFFER_BYTES)
        .min(MAX_INITIAL_BUFFER_BYTES))
}

async fn get_object(
    client: &s3::Client,
    bucket: &str,
    key: &str,
) -> anyhow::Result<s3::operation::get_object::GetObjectOutput> {
    client
        .get_object()
        .bucket(bucket)
        .key(key)
        .send()
        .await
        .context("could not get object from S3")
}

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

/// Gets an object without allowing its declared or streamed body to exceed
/// `max_bytes`.
pub async fn get_bounded(
    client: &s3::Client,
    bucket: &str,
    key: &str,
    max_bytes: u64,
) -> anyhow::Result<Vec<u8>> {
    let mut response = get_object(client, bucket, key).await?;
    let initial_capacity = check_declared_size(response.content_length(), max_bytes)?;
    let mut bytes = Vec::with_capacity(initial_capacity);
    let mut received = 0;

    while let Some(chunk) = response
        .body
        .try_next()
        .await
        .context("could not read S3 body")?
    {
        received = check_size(received, chunk.len(), max_bytes)?;
        bytes.extend_from_slice(&chunk);
    }

    Ok(bytes)
}

/// Streams an object to a file without allowing its declared or streamed body
/// to exceed `max_bytes`.
pub async fn download_to_file(
    client: &s3::Client,
    bucket: &str,
    key: &str,
    path: &Path,
    max_bytes: u64,
) -> anyhow::Result<()> {
    let mut response = get_object(client, bucket, key).await?;
    check_declared_size(response.content_length(), max_bytes)?;

    let mut file = tokio::fs::File::create(path)
        .await
        .context("could not create S3 download file")?;
    let mut received = 0;
    while let Some(chunk) = response
        .body
        .try_next()
        .await
        .context("could not read S3 body")?
    {
        received = check_size(received, chunk.len(), max_bytes)?;
        file.write_all(&chunk)
            .await
            .context("could not write S3 download file")?;
    }
    file.flush()
        .await
        .context("could not flush S3 download file")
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
