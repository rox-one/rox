//! Whether anybody has started a task yet.

use crate::{EditReceipt, PropertiesErr, PropertiesService, PropertyAccessReceiptExt, ViewReceipt};
use properties_types::service::property_value::PropertyValue;
use system_properties_core::model::SystemPropertyKey;

/// Name of the Status a new task has.
const NOT_STARTED: &str = "Not Started";

/// Whether the task still has its first status, or none at all.
///
/// Work seen elsewhere, such as a branch on GitHub, may start such a task. Any
/// other status is somebody's decision and stays.
#[tracing::instrument(skip_all, fields(task_id = %edit.entity_id()), err)]
pub async fn task_has_not_started<S: PropertiesService>(
    properties: &S,
    view: &ViewReceipt,
    edit: &EditReceipt,
) -> Result<bool, PropertiesErr> {
    let current = properties
        .get_system_property_value(view, SystemPropertyKey::Status)
        .await?;
    match current {
        None => Ok(true),
        Some(PropertyValue::SelectOption(options)) if options.is_empty() => Ok(true),
        Some(PropertyValue::SelectOption(options)) => {
            let not_started = properties
                .catalog_status_option_by_name(edit, None, NOT_STARTED)
                .await?;
            Ok(options == [not_started])
        }
        Some(_) => Ok(false),
    }
}
