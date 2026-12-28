//! Push titles that call people by the address they show.
//!
//! The service that sends a notification writes its push title from the
//! sender's id, so the title names a person by the first part of their login
//! address. That part is no address, and the last check of finished pushes
//! cannot find it. Here the notification is still at hand, so its title is
//! written again from the ids of the shown addresses.

#[cfg(test)]
mod test;

use model_notifications::NotifEvent;
use notification_core::models::NotificationTitle;
use notification_core::models::queue_message::{IngressQueueMessage, RawIngressQueueMessage};
use notification_core::ports::NotificationIngressQueue;
use notification_outbound::shown_addresses::ShownAddresses;
use rootcause::Report;
use rox_user_id::cowlike::CowLike;
use rox_user_id::user_id::RoxUserIdStr;
use serde_json::json;

/// An ingress queue whose messages carry the titles to show.
pub struct ShownPushTitles<Q> {
    queue: Q,
    addresses: ShownAddresses<()>,
}

impl<Q> ShownPushTitles<Q> {
    /// Reads from `queue`, and who hides which address from `db`.
    pub fn new(queue: Q, db: sqlx::PgPool) -> Self {
        Self {
            queue,
            addresses: ShownAddresses::new((), db),
        }
    }

    async fn show(&self, message: &mut IngressQueueMessage) -> Result<(), Report> {
        let request = &mut message.request;
        let Some(sent) = request.push_title() else {
            return Ok(());
        };
        let mut sender = request.sender_id().map(|id| id.clone().into_owned());
        let mut content = request.notification().content().clone();
        let tag = request.notification().tag().as_ref().to_owned();
        // A type without an event here, or a title that is not the event's own,
        // stays as it was sent.
        if title(&tag, &sender, &content).as_deref() != Some(sent) {
            return Ok(());
        }
        self.addresses
            .show_ids(vec![(&mut sender, &mut content)], None)
            .await?;
        if let Some(shown) = title(&tag, &sender, &content) {
            request.set_push_title(shown);
        }
        Ok(())
    }
}

/// The title of the event stored as `tag` and `content`, when it has one.
fn title(
    tag: &str,
    sender: &Option<RoxUserIdStr<'static>>,
    content: &serde_json::Value,
) -> Option<String> {
    let event = json!({ "tag": tag, "content": content });
    let event: NotifEvent = serde_json::from_value(event).ok()?;
    let sender = sender.as_ref().map(CowLike::copied);
    event.format_title(sender).ok()
}

impl<Q: NotificationIngressQueue> NotificationIngressQueue for ShownPushTitles<Q> {
    async fn publish(&self, message: IngressQueueMessage) -> Result<(), Report> {
        self.queue.publish(message).await
    }

    /// When the choices cannot be read, the messages stay in the queue and come
    /// again.
    async fn receive_messages(&self) -> Result<Vec<RawIngressQueueMessage>, Report> {
        let mut messages = self.queue.receive_messages().await?;
        for message in &mut messages {
            self.show(&mut message.body).await?;
        }
        Ok(messages)
    }

    async fn delete_message(&self, receipt_handle: &str) -> Result<(), Report> {
        self.queue.delete_message(receipt_handle).await
    }
}
