use shared_types::part_upload::{PartUploadAnswer, PartUploadStep};

use super::*;
use crate::ports::DocumentPartUploadService;

const DOCUMENT_ID: &str = "doc-1";
const VERSION_ID: i64 = 7;
const SIZE: u64 = 200_000_000;

fn owner() -> Owner {
    Owner::from_principal_str("macro|owner@example.com").unwrap()
}

fn repo_with(file_type: &'static str, content: DocumentContent, deleted: bool) -> MockDocumentRepo {
    let mut repo = make_mock_repo();
    repo.expect_get_basic_document().returning(move |_| {
        Box::pin(std::future::ready(Ok(DocumentBasic {
            document_id: DOCUMENT_ID.to_string(),
            document_name: "report".to_string(),
            owner: owner(),
            file_type: Some(file_type.to_string()),
            sub_type: None,
            branched_from_id: None,
            branched_from_version_id: None,
            document_family_id: None,
            project_id: None,
            deleted_at: deleted.then(chrono::Utc::now),
        })))
    });
    repo.expect_get_persisted_document_content()
        .returning(move |_| Box::pin(std::future::ready(Ok(Some(content.clone())))));
    repo.expect_get_document_version_id()
        .returning(|_| Box::pin(std::future::ready(Ok((VERSION_ID, false)))));
    repo
}

fn pending() -> DocumentContent {
    DocumentContent::pending_at(DocumentContentLocation::ObjectStorage)
}

fn steps() -> [PartUploadStep; 4] {
    let upload_id = "upload-1".to_string();
    [
        PartUploadStep::Start { size: SIZE },
        PartUploadStep::Link {
            upload_id: upload_id.clone(),
            size: SIZE,
            part_number: 1,
        },
        PartUploadStep::Complete {
            upload_id: upload_id.clone(),
            size: SIZE,
        },
        PartUploadStep::Abort { upload_id },
    ]
}

async fn run(
    repo: MockDocumentRepo,
    uploads: &RecordingUploadUrlPort,
    step: PartUploadStep,
) -> Result<PartUploadAnswer, DocumentError> {
    let service = DocumentServiceImpl::new(
        repo,
        test_cloudfront_config(),
        crate::ports::sync::MockDocumentSyncPort::new(),
        uploads.clone(),
        TestTaskPropertiesPort,
        TestConnectionService::default(),
        TestEntityAccessManagementService::default(),
        TestForeignEntityService::default(),
        TestEventBroker::default(),
    );
    service
        .run_part_upload_step(
            EntityAccessReceipt::try_new_authenticated_user(
                RoxUserIdStr::parse_from_str("macro|owner@example.com")
                    .unwrap()
                    .into_owned(),
                entity_access_core::models::Entity {
                    entity_id: DOCUMENT_ID.into(),
                    entity_type: EntityType::Document,
                },
                entity_access_core::models::EntityPermission::AccessLevel {
                    access_level:
                        permissions_types::share_permission::access_level::AccessLevel::Edit,
                },
            )
            .unwrap(),
            step,
        )
        .await
}

#[tokio::test]
async fn every_step_acts_on_the_object_the_finalizer_waits_for() {
    for (file_type, key) in [
        (
            "pdf",
            build_cloud_storage_bucket_document_key(&owner(), DOCUMENT_ID, VERSION_ID),
        ),
        (
            "docx",
            build_docx_staging_bucket_document_key(&owner(), DOCUMENT_ID, VERSION_ID),
        ),
    ] {
        for step in steps() {
            let uploads = RecordingUploadUrlPort::default();
            run(
                repo_with(file_type, pending(), false),
                &uploads,
                step.clone(),
            )
            .await
            .unwrap();
            assert_eq!(
                *uploads.part_steps.lock().unwrap(),
                [(key.clone(), step)],
                "{file_type}"
            );
        }
    }
}

#[tokio::test]
async fn a_document_with_its_file_takes_no_other() {
    for step in steps() {
        let uploads = RecordingUploadUrlPort::default();
        let ready = DocumentContent::ready(DocumentContentLocation::ObjectStorage);
        let answer = run(repo_with("pdf", ready, false), &uploads, step.clone()).await;
        let reached_storage = !uploads.part_steps.lock().unwrap().is_empty();
        match step {
            PartUploadStep::Abort { .. } => assert!(answer.is_ok() && reached_storage),
            // Its answer got lost, and the finalizer was faster than the retry.
            PartUploadStep::Complete { .. } => {
                assert_eq!(answer.unwrap(), PartUploadAnswer::Completed);
                assert!(!reached_storage);
            }
            _ => {
                assert!(matches!(answer, Err(DocumentError::Conflict(_))));
                assert!(!reached_storage);
            }
        }
    }
}

#[tokio::test]
async fn a_deleted_document_takes_only_an_abort() {
    for step in steps() {
        let uploads = RecordingUploadUrlPort::default();
        let answer = run(repo_with("pdf", pending(), true), &uploads, step.clone()).await;
        if step.sends_file() {
            assert!(matches!(answer, Err(DocumentError::BadRequest(_))));
            assert!(uploads.part_steps.lock().unwrap().is_empty());
        } else {
            assert!(answer.is_ok());
        }
    }
}

#[tokio::test]
async fn a_spreadsheet_has_no_file_to_send() {
    let uploads = RecordingUploadUrlPort::default();
    let answer = run(
        repo_with("spreadsheet", pending(), false),
        &uploads,
        PartUploadStep::Start { size: SIZE },
    )
    .await;
    assert!(matches!(answer, Err(DocumentError::BadRequest(_))));
}
