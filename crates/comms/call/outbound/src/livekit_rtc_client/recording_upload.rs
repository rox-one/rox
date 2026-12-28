//! Asks the recordings' storage whether it takes a file before a recorder
//! starts.
//!
//! The recorder uploads only once the recording ends, so storage that refuses
//! writes, because it is full or the key has no access, loses the whole
//! recording, after it used up recorder minutes.

use std::time::Duration;

use aws_sdk_s3::config::{BehaviorVersion, Credentials, Region};
use aws_sdk_s3::primitives::ByteStream;
use call_core::models::EgressS3Config;

#[cfg(test)]
mod test;

/// Overwritten by each check, so the checks never add up.
const CHECK_KEY: &str = "calls/.write-check";
/// A slow answer must not hold back the start of a recording.
const CHECK_TIMEOUT: Duration = Duration::from_secs(3);
const FORBIDDEN: u16 = 403;

/// Fails when the storage at `endpoint` refuses to write a recording.
///
/// Only a refusal counts. The recorder reaches the storage from elsewhere, so
/// an address this service can't open, or a slow answer, says nothing about
/// the upload and the recording starts.
#[tracing::instrument(
    name = "call.recording.check_upload",
    err,
    skip_all,
    fields(outcome = tracing::field::Empty)
)]
pub(super) async fn check_recording_upload(
    config: &EgressS3Config,
    endpoint: &str,
) -> anyhow::Result<()> {
    let client = aws_sdk_s3::Client::from_conf(
        aws_sdk_s3::Config::builder()
            .behavior_version(BehaviorVersion::latest())
            .region(Region::new(config.region.clone()))
            .credentials_provider(Credentials::new(
                &config.access_key,
                &config.secret,
                None,
                None,
                "call_recording",
            ))
            .endpoint_url(endpoint)
            .force_path_style(true)
            .build(),
    );
    let write = client
        .put_object()
        .bucket(&config.bucket)
        .key(CHECK_KEY)
        .body(ByteStream::from_static(b"ok"))
        .send();

    let span = tracing::Span::current();
    match tokio::time::timeout(CHECK_TIMEOUT, write).await {
        Ok(Ok(_)) => {
            span.record("outcome", "accepted");
            Ok(())
        }
        Ok(Err(error))
            if error
                .raw_response()
                .is_some_and(|response| response.status().as_u16() == FORBIDDEN) =>
        {
            span.record("outcome", "refused");
            Err(anyhow::Error::from(error)
                .context("the recordings' storage refuses new files: it is full or denies access"))
        }
        Ok(Err(error)) => {
            span.record("outcome", "unknown");
            tracing::warn!(error=?error, "could not check the recordings' storage");
            Ok(())
        }
        Err(_) => {
            span.record("outcome", "timed_out");
            Ok(())
        }
    }
}
