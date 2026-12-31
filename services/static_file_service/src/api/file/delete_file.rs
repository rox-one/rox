use crate::api::context::AuthorizationService;
use crate::service::dynamodb::client::DynamodbClient;
use crate::service::dynamodb::model::DeleteError;
use crate::service::s3::client::S3Client;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::IntoResponse;
use axum::response::Response;
use std::sync::Arc;
use {
    rox_authorization_inbound::RoxAuthorizationExtractor,
    rox_authorization_inbound::UserOrInternal, rox_authorization_inbound::UserOrInternalCaller,
};

#[derive(serde::Deserialize)]
pub struct Params {
    pub file_id: String,
}

#[utoipa::path(
    delete,
    path = "/api/file/{file_id}",
    params(
        ("file_id" = String, Path, description = "File ID")
    ),
    responses(
      (status = 200, body = String),
      (status = 401, body = String),
      (status = 403, body = String),
      (status = 404, body = String),
    )
  )
]
#[tracing::instrument(
    skip(metadata_client, storage_client, user),
    fields(actor = %user.acting_entity())
)]
pub async fn handle_delete_file(
    State(metadata_client): State<DynamodbClient>,
    State(storage_client): State<Arc<S3Client>>,
    user: RoxAuthorizationExtractor<AuthorizationService, UserOrInternal>,
    Path(Params { file_id }): Path<Params>,
) -> Result<Response, Response> {
    let metadata = metadata_client
        .get_metadata(file_id.as_str())
        .await
        .map_err(|err| {
            tracing::error!(error=?err, "failed to delete file");
            (StatusCode::INTERNAL_SERVER_ERROR, "internal server error").into_response()
        })?
        .ok_or_else(|| (StatusCode::NOT_FOUND, "not found").into_response())?;

    // Skip owner check for internal requests
    let is_internal = user.authorization.caller == UserOrInternalCaller::Internal;
    if !is_internal && metadata.owner_id != user.authorization.user.rox_user_id.as_ref() {
        tracing::warn!("delete requested by non-owner");
        return Err((StatusCode::FORBIDDEN, "access denied").into_response());
    }

    metadata_client
        .begin_delete(&metadata.file_id)
        .await
        .map_err(|error| {
            tracing::warn!(error=?error, "file is already being deleted");
            (StatusCode::NOT_FOUND, "not found").into_response()
        })?;

    if let Err(error) = storage_client
        .hard_delete_object(metadata.s3_key.clone())
        .await
    {
        tracing::error!(error=?error, "failed to delete s3 object");
        metadata_client
            .cancel_delete(&metadata.file_id)
            .await
            .inspect_err(|rollback_error| {
                tracing::error!(error=?rollback_error, "failed to cancel file deletion")
            })
            .ok();
        return Err((StatusCode::INTERNAL_SERVER_ERROR, "internal server error").into_response());
    }

    if let Err(error) = metadata_client
        .delete_metadata(&metadata)
        .await
    {
        metadata_client
            .cancel_delete(&metadata.file_id)
            .await
            .inspect_err(|rollback_error| {
                tracing::error!(error=?rollback_error, "failed to cancel file deletion")
            })
            .ok();
        return Err(match error {
            DeleteError::NotFound(not_found) => {
                tracing::warn!(error=?not_found, "metadata not found");
                (StatusCode::NOT_FOUND, "not found").into_response()
            }
            DeleteError::Other(error) => {
                tracing::error!(error, "error deleting metadata");
                (StatusCode::INTERNAL_SERVER_ERROR, "internal server error").into_response()
            }
        });
    }

    let scaled_prefix = format!("file/{file_id}/");
    storage_client
        .delete_objects_by_prefix(&scaled_prefix)
        .await
        .inspect_err(|e| tracing::warn!(error=?e, "failed to delete scaled variants"))
        .ok();

    Ok((StatusCode::OK, "Ok".to_string()).into_response())
}
