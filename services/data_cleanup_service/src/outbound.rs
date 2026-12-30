//! Each job's storage: what is due, and how it is erased.

pub mod chats;
pub mod crm_trash;
pub mod documents;
pub mod email_attachments;
pub mod email_pictures;
pub mod link_attempts;
pub mod message_files;
pub mod notifications;
pub mod projects;
pub mod session;
mod stored_file_uses;
#[cfg(test)]
mod test_support;

use std::time::Duration;

use rootcause::{Report, prelude::ResultExt as _};
use rox_event_broker_core::{RoxEvent, RoxEventBroker, RoxEventBrokerService};
use rox_event_broker_outbound::{
    kafka_event_publisher::KafkaEventPublisher, spawner::GlobalSpawner,
};

/// The event broker an erasing run publishes purge events through.
pub type EventBroker = RoxEventBrokerService<KafkaEventPublisher, GlobalSpawner>;

/// How long one item may wait for its purge event while its row is locked.
const EVENT_TIMEOUT: Duration = Duration::from_secs(30);

/// Publish a purge event and wait until it is delivered: search and the other
/// readers must hear of an item before it is gone.
async fn deliver<B: RoxEventBroker, E: RoxEvent>(
    event_broker: &B,
    event: &E,
) -> Result<(), Report> {
    let delivery = event_broker
        .send_event(event)
        .context("the purge event was refused")?;
    tokio::time::timeout(EVENT_TIMEOUT, delivery)
        .await
        .context("the purge event was not delivered in time")?
        .context("the purge event's delivery task failed")?
        .context("the purge event was not delivered")?;
    Ok(())
}
