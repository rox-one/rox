//! S3 multipart uploads driven by a client that holds no credentials: the
//! client asks for one short-lived link per part and PUTs the bytes itself.

use std::{collections::HashMap, time::Duration};

use anyhow::{Context, anyhow};
use aws_sdk_s3::{
    Client,
    error::ProvideErrorMetadata,
    presigning::PresigningConfig,
    types::{CompletedMultipartUpload, CompletedPart},
};
use shared_types::part_upload::{
    PART_BYTES, PartPlan, PartUploadAnswer, PartUploadError, PartUploadStep,
};

/// As long as the link of a whole-file upload.
const PART_LINK_LIFETIME: Duration = Duration::from_secs(2 * 60);

/// Storage's code for an upload it doesn't know, or that already ended.
const NO_SUCH_UPLOAD: &str = "NoSuchUpload";

/// The object the parts become.
#[derive(Clone, Copy)]
pub struct PartUploadObject<'a> {
    /// The bucket.
    pub bucket: &'a str,
    /// The object's key. It can start with the owner's email: never log it.
    pub key: &'a str,
    /// The MIME type stored with the object.
    pub content_type: &'a str,
}

/// Runs one step of the upload of `object`. A `Link` answer carries the URL
/// for the host that signed it; the caller maps it to the public one.
pub async fn run_part_upload_step(
    client: &Client,
    object: PartUploadObject<'_>,
    step: PartUploadStep,
) -> Result<PartUploadAnswer, PartUploadError> {
    match step {
        PartUploadStep::Start { size } => start(client, object, PartPlan::new(size)?).await,
        PartUploadStep::Link {
            upload_id,
            size,
            part_number,
        } => {
            if PartPlan::new(size)?.part_size(part_number).is_none() {
                return Err(PartUploadError::Invalid("the file has no such part"));
            }
            link(client, object, &upload_id, part_number).await
        }
        PartUploadStep::Complete { upload_id, size } => {
            complete(client, object, &upload_id, PartPlan::new(size)?).await
        }
        PartUploadStep::Abort { upload_id } => abort(client, object, &upload_id).await,
    }
}

/// A failure that names only storage's error code: the answer itself can quote
/// the key, which can start with the owner's email.
fn storage_failure(what: &'static str, error: &impl ProvideErrorMetadata) -> PartUploadError {
    PartUploadError::Storage(anyhow!(
        "{what}: {}",
        error.code().unwrap_or("no usable answer from storage")
    ))
}

async fn start(
    client: &Client,
    object: PartUploadObject<'_>,
    plan: PartPlan,
) -> Result<PartUploadAnswer, PartUploadError> {
    refuse_if_stored(client, object).await?;
    let created = client
        .create_multipart_upload()
        .bucket(object.bucket)
        .key(object.key)
        .content_type(object.content_type)
        .send()
        .await
        .map_err(|error| storage_failure("could not start a part upload", &error))?;
    Ok(PartUploadAnswer::Started {
        upload_id: created
            .upload_id
            .context("storage started a part upload without an id")?,
        part_size: PART_BYTES,
        part_count: plan.part_count(),
    })
}

async fn link(
    client: &Client,
    object: PartUploadObject<'_>,
    upload_id: &str,
    part_number: u32,
) -> Result<PartUploadAnswer, PartUploadError> {
    let link = client
        .upload_part()
        .bucket(object.bucket)
        .key(object.key)
        .upload_id(upload_id)
        .part_number(part_number as i32)
        .presigned(PresigningConfig::expires_in(PART_LINK_LIFETIME).context("link lifetime")?)
        .await
        .map_err(|error| storage_failure("could not sign a part link", &error))?;
    Ok(PartUploadAnswer::Link {
        presigned_url: link.uri().to_owned(),
    })
}

/// Storage's own list of the parts is used, not the uploader's word for them:
/// every part must have arrived with the size the plan gives it.
async fn complete(
    client: &Client,
    object: PartUploadObject<'_>,
    upload_id: &str,
    plan: PartPlan,
) -> Result<PartUploadAnswer, PartUploadError> {
    let Some(mut stored) = stored_parts(client, object, upload_id).await? else {
        // Completing an upload ends it, so a repeat finds the object instead.
        return if stored_size(client, object).await? == Some(plan.size()) {
            Ok(PartUploadAnswer::Completed)
        } else {
            Err(PartUploadError::Gone)
        };
    };

    let parts: Vec<CompletedPart> = (1..=plan.part_count())
        .filter_map(|number| {
            let (size, etag) = stored.remove(&number)?;
            (plan.part_size(number) == Some(size)).then(|| {
                CompletedPart::builder()
                    .part_number(number as i32)
                    .e_tag(etag)
                    .build()
            })
        })
        .collect();
    let missing = plan.part_count() as usize - parts.len();
    if missing > 0 {
        return Err(PartUploadError::Incomplete(missing));
    }
    refuse_if_stored(client, object).await?;

    client
        .complete_multipart_upload()
        .bucket(object.bucket)
        .key(object.key)
        .upload_id(upload_id)
        .multipart_upload(
            CompletedMultipartUpload::builder()
                .set_parts(Some(parts))
                .build(),
        )
        .send()
        .await
        .map_err(|error| storage_failure("could not put the parts together", &error))?;
    Ok(PartUploadAnswer::Completed)
}

async fn abort(
    client: &Client,
    object: PartUploadObject<'_>,
    upload_id: &str,
) -> Result<PartUploadAnswer, PartUploadError> {
    let aborted = client
        .abort_multipart_upload()
        .bucket(object.bucket)
        .key(object.key)
        .upload_id(upload_id)
        .send()
        .await;
    match aborted {
        Ok(_) => Ok(PartUploadAnswer::Aborted),
        Err(error) if error.code() == Some(NO_SUCH_UPLOAD) => Ok(PartUploadAnswer::Aborted),
        Err(error) => Err(storage_failure("could not drop a part upload", &error)),
    }
}

/// The size and ETag of each part storage holds, or `None` when it knows no
/// such upload.
async fn stored_parts(
    client: &Client,
    object: PartUploadObject<'_>,
    upload_id: &str,
) -> Result<Option<HashMap<u32, (u64, String)>>, PartUploadError> {
    let mut parts = HashMap::new();
    let mut marker = None;
    loop {
        let page = client
            .list_parts()
            .bucket(object.bucket)
            .key(object.key)
            .upload_id(upload_id)
            .set_part_number_marker(marker.take())
            .send()
            .await;
        let page = match page {
            Ok(page) => page,
            Err(error) if error.code() == Some(NO_SUCH_UPLOAD) => return Ok(None),
            Err(error) => {
                return Err(storage_failure(
                    "could not list the parts of an upload",
                    &error,
                ));
            }
        };
        for part in page.parts() {
            if let (Some(number), Some(size), Some(etag)) =
                (part.part_number(), part.size(), part.e_tag())
                && let (Ok(number), Ok(size)) = (u32::try_from(number), u64::try_from(size))
            {
                parts.insert(number, (size, etag.to_owned()));
            }
        }
        match page.next_part_number_marker() {
            Some(next) if page.is_truncated() == Some(true) => marker = Some(next.to_owned()),
            _ => return Ok(Some(parts)),
        }
    }
}

/// A new document or folder is stored once. What takes it over can need a
/// while to say so, and a second copy meanwhile would replace the first.
async fn refuse_if_stored(
    client: &Client,
    object: PartUploadObject<'_>,
) -> Result<(), PartUploadError> {
    match stored_size(client, object).await? {
        Some(_) => Err(PartUploadError::AlreadyStored),
        None => Ok(()),
    }
}

/// The size of the object, or `None` when storage has none.
async fn stored_size(
    client: &Client,
    object: PartUploadObject<'_>,
) -> Result<Option<u64>, PartUploadError> {
    match client
        .head_object()
        .bucket(object.bucket)
        .key(object.key)
        .send()
        .await
    {
        Ok(head) => Ok(Some(
            head.content_length()
                .and_then(|len| u64::try_from(len).ok())
                .unwrap_or_default(),
        )),
        Err(error)
            if error
                .as_service_error()
                .is_some_and(|error| error.is_not_found()) =>
        {
            Ok(None)
        }
        Err(error) => Err(storage_failure(
            "could not look up an uploaded object",
            &error,
        )),
    }
}

#[cfg(test)]
mod test;
