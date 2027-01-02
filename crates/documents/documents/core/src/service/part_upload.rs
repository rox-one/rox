//! Send a new document's file in parts.

use shared_types::part_upload::{PartUploadAnswer, PartUploadError, PartUploadStep};

use super::*;
use crate::ports::DocumentPartUploadService;
use crate::upload_finalize::upload_version;

impl<
    R: DocumentRepo,
    U: PresignedUploadUrlPort,
    T: TaskPropertiesPort,
    C: ConnectionService,
    Eam: EntityAccessManagementService,
    F: ForeignEntityService,
    B: RoxEventBroker,
    S: DocumentSyncPort,
> DocumentPartUploadService for DocumentServiceImpl<R, U, T, C, Eam, F, B, S>
{
    /// The parts end up as the same object a whole-file link stores, so the
    /// upload finalizer takes over from there as it always does.
    #[tracing::instrument(
        name = "document.part_upload_step",
        err,
        skip_all,
        fields(document_id = %receipt.entity().entity_id, step = step.name())
    )]
    async fn run_part_upload_step(
        &self,
        receipt: EntityAccessReceipt<EditAccessLevel>,
        step: PartUploadStep,
    ) -> Result<PartUploadAnswer, DocumentError> {
        let document_id = &receipt.entity().entity_id;
        let document = self
            .repo
            .get_basic_document(document_id)
            .await
            .map_err(|error| map_basic_document_error(document_id, error.into()))?;
        let file_type = document.try_file_type();

        if step.sends_file() {
            if document.deleted_at.is_some() {
                return Err(DocumentError::BadRequest(
                    "cannot upload to a deleted document".to_string(),
                ));
            }
            if matches!(
                file_type,
                Some(FileType::Artifact) | Some(FileType::Spreadsheet)
            ) {
                return Err(DocumentError::BadRequest(
                    "this document has no file to upload".to_string(),
                ));
            }
            // A late step must not replace the content a document has.
            let content = self.content_for_document(document_id, file_type).await?;
            if content.state == DocumentContentState::Ready {
                return match step {
                    // The finalizer can be done before a lost answer is asked
                    // for again.
                    PartUploadStep::Complete { .. } => Ok(PartUploadAnswer::Completed),
                    _ => Err(DocumentError::Conflict(
                        "the document already has its file".to_string(),
                    )),
                };
            }
        }

        let (version_id, _) = upload_version(&self.repo, document_id, file_type).await?;
        let key = match file_type {
            Some(FileType::Docx) => {
                build_docx_staging_bucket_document_key(&document.owner, document_id, version_id)
            }
            _ => build_cloud_storage_bucket_document_key(&document.owner, document_id, version_id),
        };
        self.upload_url_service
            .run_part_upload_step(&key, file_type, step)
            .await
            .map_err(|error| match error {
                PartUploadError::Invalid(reason) => DocumentError::BadRequest(reason.to_string()),
                PartUploadError::Gone => DocumentError::Gone,
                PartUploadError::Incomplete(_) | PartUploadError::AlreadyStored => {
                    DocumentError::Conflict(error.to_string())
                }
                PartUploadError::Storage(error) => DocumentError::Internal(error),
            })
    }
}
