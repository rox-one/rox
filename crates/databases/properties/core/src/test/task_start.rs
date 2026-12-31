//! Only a task nobody has started may be started by work seen elsewhere.

use super::*;
use crate::task_start::task_has_not_started;

const TASK_ID: &str = "11111111-1111-1111-1111-111111111111";
const NOT_STARTED: Uuid = Uuid::from_u128(1);
const IN_REVIEW: Uuid = Uuid::from_u128(2);

async fn has_not_started(status: Option<PropertyValue>) -> bool {
    let mut repo = MockPropertiesRepo::new();
    expect_task_storage(&mut repo, TASK_ID.parse().unwrap());
    repo.expect_get_entity_property_value()
        .withf(|_, kind, definition| {
            *kind == EntityType::Task && *definition == SystemPropertyKey::STATUS_UUID
        })
        .return_once(move |_, _, _| Box::pin(async move { Ok(status) }));
    repo.expect_task_catalog_status_option_by_name()
        .withf(|task, name| task == TASK_ID && name == "Not Started")
        .returning(|_, _| Box::pin(async { Ok(Some(stored_status_option(NOT_STARTED))) }));
    let service = service_with_event_broker(repo, RecordingEventBroker::default());

    task_has_not_started(
        &service,
        &view_receipt(TASK_ID, EntityType::Task),
        &edit_receipt(TASK_ID, EntityType::Task),
    )
    .await
    .unwrap()
}

#[tokio::test]
async fn a_task_with_its_first_status_or_none_has_not_started() {
    assert!(has_not_started(None).await);
    assert!(has_not_started(Some(PropertyValue::SelectOption(vec![]))).await);
    assert!(has_not_started(Some(PropertyValue::SelectOption(vec![NOT_STARTED]))).await);
}

#[tokio::test]
async fn a_task_with_any_other_status_has_started() {
    assert!(!has_not_started(Some(PropertyValue::SelectOption(vec![IN_REVIEW]))).await);
}
