//! Handler for `POST /documents/{document_id}/part_upload`.

use axum::{Json, extract::State};
use documents_core::{
    adapters::DocumentAdapters, models::DocumentError, ports::DocumentPartUploadService,
};
use entity_access_core::ports::EntityAccessService;
use entity_access_inbound::axum_extractors::DocumentAccessExtractor;
use permissions_types::share_permission::access_level::EditAccessLevel;
use rox_authorization_core::ports::RoxAuthorizationService;
use shared_types::part_upload::{PartUploadAnswer, PartUploadStep};

use super::{DocumentRejection, DocumentRouterState};

/// Send a new document's file in parts instead of one PUT to its
/// `presignedUrl`, for files too large for one request.
///
/// `start`, then a `link` for each part right before its bytes are PUT there,
/// then `complete`. `abort` drops what was sent.
#[utoipa::path(
    tag = "document",
    post,
    path = "/documents/{document_id}/part_upload",
    operation_id = "document_part_upload",
    params(("document_id" = String, Path, description = "Document ID")),
    request_body = PartUploadStep,
    responses(
        (status = 200, body = PartUploadAnswer),
        (status = 400, body = model_error_response::ErrorResponse),
        (status = 401, body = model_error_response::ErrorResponse),
        (status = 404, body = model_error_response::ErrorResponse),
        (status = 409, description = "The document already has its file, or parts are missing", body = model_error_response::ErrorResponse),
        (status = 410, description = "The upload was dropped", body = model_error_response::ErrorResponse),
        (status = 500, body = model_error_response::ErrorResponse),
    )
)]
#[tracing::instrument(err, skip_all)]
pub async fn part_upload_handler<
    T: DocumentPartUploadService,
    Svc: EntityAccessService,
    Auth: RoxAuthorizationService,
    Adapters: DocumentAdapters,
>(
    access: DocumentAccessExtractor<EditAccessLevel, Svc, Auth>,
    State(state): State<DocumentRouterState<T, Svc, Auth, Adapters>>,
    Json(step): Json<PartUploadStep>,
) -> Result<Json<PartUploadAnswer>, DocumentRejection<DocumentError>> {
    state
        .service
        .run_part_upload_step(access.entity_access_receipt, step)
        .await
        .map(Json)
        .map_err(DocumentRejection)
}
