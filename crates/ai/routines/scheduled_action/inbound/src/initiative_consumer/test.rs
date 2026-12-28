use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use bot_id::BotId;
use chrono::{DateTime, Utc};
use rdkafka::message::{OwnedMessage as KafkaOwnedMessage, Timestamp};
use rox_user_id::user_id::RoxUserIdStr;
use scheduled_action_core::initiative::signals::{Signal, SignalStore};
use serde_json::{Value, json};

use super::*;

type OwnedMessage = rox_event_broker_inbound::KafkaMessage<KafkaOwnedMessage>;

const TOPIC: &str = "macro.notifications";
const ADA: &str = "macro|ada@example.com";
const BEA: &str = "macro|bea@example.com";
const AT: &str = "2026-11-09T12:00:00Z";

fn person(id: &'static str) -> RoxUserIdStr<'static> {
    RoxUserIdStr::parse_from_str(id).unwrap()
}

fn record(offset: i64, payload: &Value) -> OwnedMessage {
    rox_event_broker_inbound::KafkaMessage::new(KafkaOwnedMessage::new(
        Some(serde_json::to_vec(payload).unwrap()),
        Some(b"key".to_vec()),
        TOPIC.to_owned(),
        Timestamp::NotAvailable,
        0,
        offset,
        None,
    ))
}

fn envelope(event_type: &str, metadata: Value) -> Value {
    json!({
        "event_id": "01900000-0000-7000-8000-000000000003",
        "schema_version": 1,
        "event_type": event_type,
        "metadata": metadata,
    })
}

/// A message in a conversation, as it reaches each of `owners`.
fn delivered(owners: &[&str], channel_type: &str) -> Value {
    let rows: Vec<Value> = owners
        .iter()
        .map(|owner| {
            json!({
                "owner_id": owner,
                "id": "01900000-0000-7000-8000-000000000004",
                "notification_event_type": "channel_message_send",
                "entity_type": "channel",
                "entity_id": "c1",
                "sent": true,
                "state": "unseen",
                "created_at": AT,
                "viewed_at": null,
                "updated_at": AT,
                "deleted_at": null,
                "notification_metadata": {
                    "tag": "channel_message_send",
                    "content": {"messageContent": "Hi", "channelType": channel_type},
                },
                "sender_id": "macro|cy@example.com",
            })
        })
        .collect();
    envelope(
        "notification.websocket_delivery_requested",
        json!({ "notifications": rows }),
    )
}

fn decoded(payload: &Value) -> Option<Notified> {
    let message = MessageWrapper::<_, InitiativeEvent>::new(record(0, payload));
    notified(&message.decode_payload().unwrap())
}

#[test]
fn a_delivered_notification_is_one_for_all_who_get_it() {
    let found = decoded(&delivered(&[ADA, BEA], "directMessage")).unwrap();
    let expected = Notified {
        recipients: vec![person(ADA), person(BEA)],
        sender: Some(person("macro|cy@example.com")),
        notification_type: "channel_message_send".into(),
        direct: true,
        entity_type: "channel".into(),
        entity_id: "c1".into(),
        at: AT.parse().unwrap(),
    };
    assert_eq!(found, expected);
    assert!(!decoded(&delivered(&[ADA], "public")).unwrap().direct);
    assert_eq!(decoded(&delivered(&[], "public")), None);
}

/// The words clients read for a direct conversation are the ones looked for.
#[test]
fn a_direct_conversation_is_named_as_notifications_name_it() {
    let named = serde_json::to_value(model_notifications::ChannelType::DirectMessage).unwrap();
    assert_eq!(named, "directMessage");
}

#[test]
fn a_notification_marked_as_read_reaches_nobody() {
    let update = envelope(
        "notification.statuses_updated_for_user",
        json!({ "user": ADA, "updates": [] }),
    );
    assert_eq!(decoded(&update), None);
}

#[derive(Default)]
struct State {
    messages: VecDeque<OwnedMessage>,
    committed: Vec<i64>,
    tries: usize,
}

#[derive(Clone, Default)]
struct Fake {
    state: Arc<Mutex<State>>,
    done: tokio_util::sync::CancellationToken,
}

impl EventConsumer<InitiativeEvent> for Fake {
    type MessageType<'a> = OwnedMessage;

    async fn recv<'a>(
        &'a self,
    ) -> Result<MessageWrapper<Self::MessageType<'a>, InitiativeEvent>, Report> {
        let message = self.state.lock().unwrap().messages.pop_front();
        match message {
            Some(message) => Ok(MessageWrapper::new(message)),
            None => std::future::pending().await,
        }
    }
}

impl CommittingConsumer for Fake {
    fn commit(&self, message: &OwnedMessage) -> Result<(), Report> {
        let mut state = self.state.lock().unwrap();
        state.committed.push(message.offset());
        if state.messages.is_empty() {
            self.done.cancel();
        }
        Ok(())
    }
}

/// Fails every time.
#[async_trait::async_trait]
impl SignalStore for Fake {
    async fn add(&self, _: &[RoxUserIdStr<'static>], _: &Signal) -> anyhow::Result<u64> {
        self.state.lock().unwrap().tries += 1;
        anyhow::bail!("the database is away")
    }

    async fn waiting(&self, _: BotId) -> anyhow::Result<Vec<Signal>> {
        unimplemented!()
    }

    async fn take(&self, _: BotId, _: DateTime<Utc>) -> anyhow::Result<Vec<Signal>> {
        unimplemented!()
    }

    async fn forget_before(&self, _: DateTime<Utc>) -> anyhow::Result<()> {
        unimplemented!()
    }
}

#[tokio::test(start_paused = true)]
async fn a_bad_record_never_holds_up_the_others() {
    let fake = Fake::default();
    let good = delivered(&[ADA], "directMessage");
    let bad = json!({ "event_type": "nonsense" });
    fake.state.lock().unwrap().messages =
        VecDeque::from([record(1, &bad), record(2, &good), record(3, &good)]);
    consume(
        fake.clone(),
        InitiativeSignals::new(Arc::new(fake.clone())),
        fake.done.clone().cancelled_owned(),
        Duration::from_secs(1),
    )
    .await
    .unwrap();
    let state = fake.state.lock().unwrap();
    assert_eq!(state.committed, [1, 2, 3]);
    assert_eq!(state.tries, usize::from(MAX_ATTEMPTS) * 2);
}
