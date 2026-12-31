use std::str::FromStr;

use anyhow::Context;
use axum::{
    Json, Router,
    extract::{self, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::post,
};
use shared_types::{
    convert::ConvertRequest,
    document::FileType,
    response::{EmptyResponse, ErrorResponse},
};
use {
    rox_authorization_inbound::InternalOnly, rox_authorization_inbound::RoxAuthorizationExtractor,
};

use crate::{
    process::convert::{ObjectLocation, convert_object},
    utils::{cleanup_folder, get_lok_filter_from_file_types},
};

use super::context::{ApiContext, AuthorizationService};

/// Convert call
#[utoipa::path(
        post,
        path = "/internal/convert",
        operation_id = "convert",
        security(
            ("internal" = [])
        ),
        responses(
            (status = 200, description = "convert", body = EmptyResponse),
            (status = 400, description = "invalid request", body = ErrorResponse),
            (status = 401, description = "unauthorized", body = ErrorResponse),
            (
                status = 413,
                description = "source or converted document is too large",
                body = ErrorResponse
            ),
            (status = 500, description = "internal server error", body = ErrorResponse),
        )
    )]
#[tracing::instrument(skip(ctx, _internal_authorization))]
pub async fn handler(
    State(ctx): State<ApiContext>,
    _internal_authorization: RoxAuthorizationExtractor<AuthorizationService, InternalOnly>,
    extract::Json(req): extract::Json<ConvertRequest>,
) -> Result<Response, Response> {
    let job_id = rox_uuid::generate_uuid_v7().to_string();

    tracing::info!(job_id=%job_id, "starting conversion job");

    let from_file_type: FileType = req
        .from_key
        .split('.')
        .next_back()
        .context("expected key to contain a file type")
        .and_then(|s| FileType::from_str(s).map_err(anyhow::Error::from))
        .map_err(|e| {
            tracing::error!(error=?e, job_id=%job_id, "unable to get file type");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(ErrorResponse {
                    message: "unable to get file type".into(),
                }),
            )
                .into_response()
        })?;

    let to_file_type: FileType = req
        .to_key
        .split('.')
        .next_back()
        .context("expected key to contain a file type")
        .and_then(|s| FileType::from_str(s).map_err(anyhow::Error::from))
        .map_err(|e| {
            tracing::error!(error=?e, job_id=%job_id, "unable to get file type");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(ErrorResponse {
                    message: "unable to get file type".into(),
                }),
            )
                .into_response()
        })?;

    get_lok_filter_from_file_types(&from_file_type, &to_file_type).map_err(|e| {
        tracing::error!(error=?e, job_id=%job_id, "unable to get lok filter");
        (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                message: e.to_string().into(),
            }),
        )
            .into_response()
    })?;

    let result = convert_object(
        &job_id,
        ObjectLocation {
            bucket: &req.from_bucket,
            key: &req.from_key,
        },
        ObjectLocation {
            bucket: &req.to_bucket,
            key: &req.to_key,
        },
        &from_file_type,
        &to_file_type,
        &ctx.s3_client,
    )
    .await;

    if let Err(e) = cleanup_folder(&job_id) {
        tracing::error!(error=?e, job_id=%job_id, "unable to cleanup folder");
    }
    result.map_err(|e| {
        if e.is_too_large() {
            tracing::warn!(job_id=%job_id, "conversion input or output is too large");
            (
                StatusCode::PAYLOAD_TOO_LARGE,
                Json(ErrorResponse {
                    message: "document is too large to convert".into(),
                }),
            )
                .into_response()
        } else {
            tracing::error!(error=?e, job_id=%job_id, "conversion failed");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(ErrorResponse {
                    message: "conversion failed".into(),
                }),
            )
                .into_response()
        }
    })?;

    Ok((StatusCode::OK, Json(EmptyResponse::default())).into_response())
}

pub fn router() -> Router<ApiContext> {
    Router::new().route("/", post(handler))
}
