//! Notes what reached the owners of bots, for the bots' next look around, from
//! the notifications Rox sends them.
//!
//! Records are handled one at a time and committed after. Noting one twice
//! changes nothing. One that can't be decoded, or keeps failing, is logged and
//! committed, so it never holds up the others: a missed signal costs a
//! proposal, never the owner's notification.

#[cfg(test)]
mod test;

use std::future::Future;
use std::time::Duration;

use kafka_util::{GroupName, InitialOffset, KafkaEventConsumer};
use notification_core::models::UserNotificationRow;
use notification_core::models::websocket_notification_event::{
    JsonNotificationMacroEvent, NotificationTopicEvent,
};
use rdkafka::consumer::CommitMode;
use rdkafka::message::{BorrowedMessage, Message};
use rootcause::Report;
use rox_event_broker_core::{
    EventConsumer, MessageWrapper, RoxEvent as _, RoxEventCollection as _, RoxEventConsumerService,
};
use rox_event_broker_inbound::kafka_event_consumer::KafkaConsumerAdapter;
use scheduled_action_core::initiative::signals::{InitiativeSignals, Notified};
use tracing::Instrument as _;

rox_event_broker_core::declare_topics!(InitiativeEvent: JsonNotificationMacroEvent);

struct InitiativeSignalsGroup;

impl GroupName for InitiativeSignalsGroup {
    const GROUP_NAME: &'static str = "bot-initiative-signals";
    // Bots look at what comes from now on, not at each topic's retention.
    const INITIAL_OFFSET: InitialOffset = InitialOffset::Latest;
}

type InitiativeKafkaAdapter = KafkaConsumerAdapter<InitiativeSignalsGroup, InitiativeEvent>;

const MAX_ATTEMPTS: u8 = 3;
// Two delays (1+2 seconds) before the third and final attempt.
const RETRY_BASE_DELAY: Duration = Duration::from_secs(1);

// Transport-only seam, so tests run the receive/note/commit loop without a
// broker.
trait CommittingConsumer: EventConsumer<InitiativeEvent> {
    fn commit(&self, message: &Self::MessageType<'_>) -> Result<(), Report>;
}

impl CommittingConsumer for InitiativeKafkaAdapter {
    fn commit(
        &self,
        message: &rox_event_broker_inbound::KafkaMessage<BorrowedMessage<'_>>,
    ) -> Result<(), Report> {
        self.commit_message(message, CommitMode::Sync)
    }
}

/// What a decoded record says reached people. A notification that was only
/// marked as read or deleted reached nobody.
fn notified(event: &InitiativeEvent) -> Option<Notified> {
    let InitiativeEvent::JsonNotificationMacroEvent(event) = event;
    let NotificationTopicEvent::WebSocketDeliveryRequested(delivery) = &event.event().event else {
        return None;
    };
    // One record holds one notification, once for each person who gets it.
    let row = delivery.notifications.first()?;
    Some(Notified {
        recipients: delivery
            .notifications
            .iter()
            .map(|row| row.owner_id.clone())
            .collect(),
        sender: row.sender_id.clone(),
        notification_type: row.notification_event_type.clone(),
        direct: is_direct(row),
        entity_type: row.entity.entity_type.to_string(),
        entity_id: row.entity.entity_id.to_string(),
        at: row.created_at,
    })
}

/// Whether it is about a message in a conversation of two.
fn is_direct(row: &UserNotificationRow<serde_json::Value>) -> bool {
    let channel_type = row.notification_metadata.pointer("/content/channelType");
    channel_type.and_then(serde_json::Value::as_str) == Some("directMessage")
}

async fn note_with_retry(signals: &InitiativeSignals, notified: &Notified, base_delay: Duration) {
    for attempt in 1..=MAX_ATTEMPTS {
        if attempt > 1 {
            tokio::time::sleep(base_delay * (1 << (attempt - 2))).await;
        }
        // The `bot_initiative.note` span records the error.
        if signals.note(notified).await.is_ok() {
            return;
        }
    }
    tracing::error!(
        outcome = "dropped",
        "noting a notification for bots kept failing; record skipped"
    );
}

async fn process_message<C: CommittingConsumer>(
    consumer: &C,
    signals: &InitiativeSignals,
    message: &MessageWrapper<C::MessageType<'_>, InitiativeEvent>,
    base_delay: Duration,
) -> Result<(), Report> {
    match message.decode_payload() {
        Ok(event) => {
            if let Some(notified) = notified(&event) {
                note_with_retry(signals, &notified, base_delay).await;
            }
        }
        Err(_) => {
            // Serde errors can carry payload strings; log only the outcome.
            tracing::warn!(outcome = "undecodable", "broker record skipped");
        }
    }
    consumer
        .commit(message.inner())
        .map_err(|_| rootcause::report!("bot initiative offset commit failed"))
}

async fn consume<C>(
    consumer: C,
    signals: InitiativeSignals,
    shutdown: impl Future<Output = ()> + Send,
    base_delay: Duration,
) -> Result<(), Report>
where
    C: CommittingConsumer,
    for<'a> C::MessageType<'a>: std::ops::Deref,
    for<'a> <C::MessageType<'a> as std::ops::Deref>::Target: Message + Sized,
{
    let consumer = RoxEventConsumerService::new(consumer);
    let mut shutdown = std::pin::pin!(shutdown);
    loop {
        let message = tokio::select! {
            biased;
            _ = &mut shutdown => return Ok(()),
            result = consumer.recv() => {
                result.map_err(|_| rootcause::report!("bot initiative consumer receive failed"))?
            }
        };
        let span =
            kafka_util::consumer_span(&**message.inner(), InitiativeSignalsGroup::GROUP_NAME);
        tokio::select! {
            biased;
            // Uncommitted: the record comes again, and noting it again changes
            // nothing.
            _ = &mut shutdown => return Ok(()),
            result = process_message(consumer.inner(), &signals, &message, base_delay)
                .instrument(span.clone()) => {
                result.inspect_err(|error| kafka_util::record_span_error(&span, error))?;
            }
        }
    }
}

/// Note what reached owners under its own consumer group, until `shutdown`.
/// Receive and commit failures end it; restart it with a fresh consumer.
pub async fn run_initiative_signals_consumer(
    brokers: &str,
    signals: InitiativeSignals,
    shutdown: impl Future<Output = ()> + Send,
) -> Result<(), Report> {
    let consumer = KafkaEventConsumer::<InitiativeSignalsGroup>::from_env(brokers)?;
    let consumer = KafkaConsumerAdapter::<InitiativeSignalsGroup, ()>::new(consumer)
        .subscribe::<InitiativeEvent>()?;
    tracing::info!(
        topics = ?InitiativeEvent::topics(),
        group = InitiativeSignalsGroup::GROUP_NAME,
        "bot initiative consumer listening"
    );
    consume(consumer, signals, shutdown, RETRY_BASE_DELAY).await
}
