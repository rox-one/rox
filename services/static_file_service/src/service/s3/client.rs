use anyhow::{Context, Result};
use aws_sdk_s3::{self, presigning::PresigningConfig};
use std::time::Duration;

#[derive(Debug)]
pub struct S3Client {
    inner: aws_sdk_s3::Client,
    storage_bucket: String,
}

impl S3Client {
    pub fn new(inner: aws_sdk_s3::Client, storage_bucket: String) -> Self {
        S3Client {
            inner,
            storage_bucket,
        }
    }

    #[tracing::instrument(skip(self))]
    pub async fn put_presigned_url(
        &self,
        key: String,
        content_type: String,
        content_length: u64,
    ) -> Result<String> {
        let duration = Duration::from_secs(2 * 60);
        let content_length =
            i64::try_from(content_length).context("content length is out of range")?;
        let presigned_url = self
            .inner
            .put_object()
            .key(key)
            .content_type(content_type)
            .content_length(content_length)
            .bucket(self.storage_bucket.clone())
            .presigned(PresigningConfig::expires_in(duration)?)
            .await
            .context("failed to create presigned url")?;

        Ok(rox_aws_config::transform_aws_url(presigned_url.uri()))
    }

    /// Deletes every version of an object. Storage without versions, or that
    /// can't list them, deletes the one object it has.
    #[tracing::instrument(skip(self))]
    pub async fn hard_delete_object(&self, key: String) -> Result<()> {
        let version_ids = self.version_ids(&key).await.unwrap_or_else(|error| {
            tracing::warn!(error=?error, "could not list object versions, deleting the current one");
            Vec::new()
        });
        if version_ids.is_empty() {
            return self.delete_object_version(&key, None).await;
        }
        for version_id in version_ids {
            self.delete_object_version(&key, version_id.as_deref())
                .await?;
        }
        Ok(())
    }

    async fn version_ids(&self, key: &str) -> Result<Vec<Option<String>>> {
        let mut key_marker = None;
        let mut version_id_marker = None;
        let mut version_ids = Vec::new();

        loop {
            let response = self
                .inner
                .list_object_versions()
                .bucket(&self.storage_bucket)
                .prefix(key)
                .set_key_marker(key_marker)
                .set_version_id_marker(version_id_marker)
                .send()
                .await
                .context("failed to list object versions")?;

            for version in response
                .versions()
                .iter()
                .filter(|version| version.key() == Some(key))
            {
                version_ids.push(version.version_id().map(str::to_string));
            }
            for marker in response
                .delete_markers()
                .iter()
                .filter(|marker| marker.key() == Some(key))
            {
                version_ids.push(marker.version_id().map(str::to_string));
            }

            let Some(next_key_marker) = response.next_key_marker() else {
                break;
            };
            key_marker = Some(next_key_marker.to_string());
            version_id_marker = response.next_version_id_marker().map(str::to_string);
        }

        Ok(version_ids)
    }

    #[tracing::instrument(skip(self))]
    pub async fn delete_object_version(&self, key: &str, version_id: Option<&str>) -> Result<()> {
        let version_id = version_id.filter(|version_id| *version_id != "null");
        self.inner
            .delete_object()
            .key(key)
            .bucket(&self.storage_bucket)
            .set_version_id(version_id.map(str::to_string))
            .send()
            .await
            .context("failed to delete object version")?;
        Ok(())
    }

    #[tracing::instrument(skip(self))]
    pub async fn get_presigned_url(&self, key: String) -> Result<String> {
        let presigned_url = self
            .inner
            .get_object()
            .bucket(self.storage_bucket.clone())
            .key(key)
            .presigned(
                aws_sdk_s3::presigning::PresigningConfig::expires_in(
                    std::time::Duration::from_secs(3600), // 1 hour
                )
                .context("failed to create presigning config")?,
            )
            .await
            .context("failed to create presigned URL")?;

        Ok(rox_aws_config::transform_aws_url(presigned_url.uri()))
    }

    #[tracing::instrument(skip(self), err)]
    pub async fn delete_objects_by_prefix(&self, prefix: &str) -> Result<()> {
        let mut continuation_token: Option<String> = None;

        loop {
            let mut req = self
                .inner
                .list_objects_v2()
                .bucket(&self.storage_bucket)
                .prefix(prefix);

            if let Some(token) = &continuation_token {
                req = req.continuation_token(token);
            }

            let response = req.send().await.context("failed to list objects")?;
            let keys: Vec<String> = response
                .contents()
                .iter()
                .filter_map(|obj| obj.key().map(String::from))
                .collect();

            if !keys.is_empty() {
                self.bulk_hard_delete_objects(keys).await;
            }

            match response.next_continuation_token() {
                Some(token) => continuation_token = Some(token.to_string()),
                None => break,
            }
        }

        Ok(())
    }

    #[tracing::instrument(skip(self), fields(count = keys.len()))]
    pub async fn bulk_hard_delete_objects(&self, keys: Vec<String>) -> Vec<Result<()>> {
        let mut all_results = Vec::with_capacity(keys.len());
        for key in keys {
            all_results.push(self.hard_delete_object(key).await);
        }
        all_results
    }
}

#[cfg(test)]
mod test {
    use aws_sdk_s3::config::{BehaviorVersion, Credentials, Region};

    use super::*;

    fn client() -> S3Client {
        let config = aws_sdk_s3::Config::builder()
            .behavior_version(BehaviorVersion::latest())
            .region(Region::new("us-east-1"))
            .credentials_provider(Credentials::new("id", "secret", None, None, "test"))
            .build();
        S3Client::new(aws_sdk_s3::Client::from_conf(config), "bucket".to_string())
    }

    #[tokio::test]
    async fn a_declared_length_is_signed_so_storage_rejects_other_sizes() {
        let url = client()
            .put_presigned_url("key".to_string(), "image/png".to_string(), 5)
            .await
            .unwrap();

        assert!(
            url.to_lowercase()
                .contains("x-amz-signedheaders=content-length"),
            "{url}"
        );
    }
}
