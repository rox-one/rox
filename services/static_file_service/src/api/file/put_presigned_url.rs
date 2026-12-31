use std::str::FromStr;

use crate::api::context::{AppState, AuthorizationService};
use crate::api::ROX_INTERNAL_USER_ID;
use crate::model::api::*;
use crate::service::dynamodb::model::{
    MetadataObject, PutMetadataError, UploadReservationLimits,
};
use axum::extract::{Json, State};
use axum::http::StatusCode;
use axum::response::IntoResponse;
use axum::response::Response;
use chrono::Utc;
use shared_types::document::FileType;
use uuid::Uuid;
use {
    rox_authorization_inbound::RoxAuthorizationExtractor, rox_authorization_inbound::UserOrInternal,
};

pub const MAX_UPLOAD_SIZE_BYTES: u64 = 300 * 1024 * 1024;
const USER_STORAGE_QUOTA_BYTES: u64 = 20 * 1024 * 1024 * 1024;
const USER_MAX_OBJECTS: u64 = 10_000;
const USER_UPLOADS_PER_MINUTE: u64 = 120;
const INTERNAL_STORAGE_QUOTA_BYTES: u64 = 1024 * 1024 * 1024 * 1024;
const INTERNAL_MAX_OBJECTS: u64 = 1_000_000;
const INTERNAL_UPLOADS_PER_MINUTE: u64 = 10_000;

#[utoipa::path(
  put,
  path = "/api/file",
  request_body = PutFileRequest,
  responses(
    (status = 200, body=PutFileResponse),
    (status = 400, body=String),
    (status = 401, body=String),
    (status = 413, body=String),
    (status = 422, body=String),
    (status = 429, body=String),
    (status = 500, body=String),
  ),
)]
#[tracing::instrument(skip(ctx, user), fields(actor = %user.acting_entity()))]
pub async fn put_presigned_url(
    State(ctx): State<AppState>,
    user: RoxAuthorizationExtractor<AuthorizationService, UserOrInternal>,
    Json(request): Json<PutFileRequest>,
) -> Result<Response, Response> {
    if request.content_length > MAX_UPLOAD_SIZE_BYTES {
        return Err((StatusCode::PAYLOAD_TOO_LARGE, "file is too large").into_response());
    }

    let content_type = if let Some(content_type) = request.content_type {
        Ok(content_type)
    } else {
        request
            .file_name
            .split(".")
            .last()
            .map(FileType::from_str)
            .and_then(Result::ok)
            .map(|file_type| file_type.mime_type().to_string())
            .ok_or_else(|| {
                (
                    StatusCode::UNSUPPORTED_MEDIA_TYPE,
                    "unknown or unsupported media type",
                )
                    .into_response()
            })
    }?;

    let request_content_length = request.content_length;

    let id: String = Uuid::new_v4().to_string();
    let static_file_key = s3_key::StaticFileKey::new(&id);
    let s3_key = static_file_key.to_key();
    let permalink = format!("{}/{}", ctx.public_url, s3_key);

    let owner_id = user.authorization.user.rox_user_id.as_ref().to_string();
    let limits = if owner_id == ROX_INTERNAL_USER_ID {
        UploadReservationLimits {
            storage_bytes: INTERNAL_STORAGE_QUOTA_BYTES,
            object_count: INTERNAL_MAX_OBJECTS,
            uploads_per_minute: INTERNAL_UPLOADS_PER_MINUTE,
        }
    } else {
        UploadReservationLimits {
            storage_bytes: USER_STORAGE_QUOTA_BYTES,
            object_count: USER_MAX_OBJECTS,
            uploads_per_minute: USER_UPLOADS_PER_MINUTE,
        }
    };

    let metadata = MetadataObject {
        file_id: id.clone(),
        content_type: content_type.clone(),
        is_uploaded: false,
        is_deleting: false,
        last_accessed: Utc::now(),
        owner_id,
        extension_data: request.extension_data,
        file_name: request.file_name,
        s3_key: s3_key.clone(),
        reserved_bytes: Some(request_content_length),
        uploaded_version_id: None,
    };

    ctx.metadata_client
        .put_metadata(&metadata, limits)
        .await
        .map_err(|err| match err {
            PutMetadataError::LimitExceeded => {
                (StatusCode::TOO_MANY_REQUESTS, "upload limit exceeded").into_response()
            }
            PutMetadataError::Other(err) => {
                tracing::error!(error=?err, "could not reserve upload");
                (StatusCode::INTERNAL_SERVER_ERROR, "internal server error").into_response()
            }
        })?;

    let upload_url = match ctx
        .storage_client
        .put_presigned_url(s3_key.clone(), content_type.clone(), request_content_length)
        .await
    {
        Ok(upload_url) => upload_url,
        Err(err) => {
            tracing::error!(error=?err, "could not create presigned url");
            if ctx
                .metadata_client
                .begin_delete(&metadata.file_id)
                .await
                .is_ok()
            {
                ctx.metadata_client
                    .delete_metadata(&metadata)
                    .await
                    .inspect_err(|cleanup_err| {
                        tracing::error!(error=?cleanup_err, "could not release failed upload reservation")
                    })
                    .ok();
            }
            return Err(
                (StatusCode::INTERNAL_SERVER_ERROR, "internal server error").into_response(),
            );
        }
    };

    Ok((
        StatusCode::OK,
        Json(PutFileResponse {
            id: id.clone(),
            upload_url,
            file_location: permalink,
        }),
    )
        .into_response())
}
