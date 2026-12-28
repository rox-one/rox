use std::sync::Mutex;

use rox_user_id::cowlike::CowLike as _;

use super::*;

/// Who was told of what.
#[derive(Default)]
struct Noted(Mutex<Vec<(Vec<RoxUserIdStr<'static>>, Signal)>>);

#[async_trait::async_trait]
impl SignalStore for Noted {
    async fn add(&self, owners: &[RoxUserIdStr<'static>], signal: &Signal) -> Result<u64> {
        let mut noted = self.0.lock().unwrap();
        noted.push((owners.to_vec(), signal.clone()));
        Ok(1)
    }

    async fn waiting(&self, _: BotId) -> Result<Vec<Signal>> {
        unimplemented!()
    }

    async fn take(&self, _: BotId, _: DateTime<Utc>) -> Result<Vec<Signal>> {
        unimplemented!()
    }

    async fn forget_before(&self, _: DateTime<Utc>) -> Result<()> {
        unimplemented!()
    }
}

fn person(name: &str) -> RoxUserIdStr<'static> {
    RoxUserIdStr::parse_from_str(&format!("macro|{name}@example.com"))
        .unwrap()
        .into_owned()
}

fn message() -> Notified {
    Notified {
        recipients: vec![person("ada"), person("bea")],
        sender: Some(person("cy")),
        notification_type: "channel_mention".into(),
        direct: false,
        entity_type: "channel".into(),
        entity_id: "c1".into(),
        at: DateTime::UNIX_EPOCH,
    }
}

async fn noted(notified: Notified) -> Vec<(Vec<RoxUserIdStr<'static>>, Signal)> {
    let store = Arc::new(Noted::default());
    let signals = InitiativeSignals::new(Arc::clone(&store) as _);
    signals.note(&notified).await.unwrap();
    store.0.lock().unwrap().clone()
}

#[tokio::test]
async fn what_people_send_an_owner_is_noted_without_its_words() {
    let found = noted(message()).await;
    assert_eq!(found.len(), 1);
    let (owners, signal) = &found[0];
    assert_eq!(*owners, [person("ada"), person("bea")]);
    assert_eq!(signal.kind, SignalKind::Message);
    assert_eq!(
        (signal.entity_type.as_str(), signal.entity_id.as_str()),
        ("channel", "c1")
    );
}

#[tokio::test]
async fn nobodys_own_doing_and_no_bots_message_starts_a_look() {
    let own = Notified {
        sender: Some(person("ada")),
        ..message()
    };
    assert_eq!(noted(own).await[0].0, [person("bea")]);
    let alone = Notified {
        sender: Some(person("ada")),
        recipients: vec![person("ada")],
        ..message()
    };
    assert!(noted(alone).await.is_empty());
    let from_a_bot = Notified {
        sender: None,
        direct: true,
        notification_type: CHANNEL_MESSAGE.into(),
        ..message()
    };
    assert!(noted(from_a_bot).await.is_empty());
}

#[tokio::test]
async fn a_message_to_a_whole_channel_is_nobodys_in_particular() {
    let sent = |direct| Notified {
        direct,
        notification_type: CHANNEL_MESSAGE.into(),
        ..message()
    };
    assert!(noted(sent(false)).await.is_empty());
    assert_eq!(noted(sent(true)).await.len(), 1);
}

#[tokio::test]
async fn a_type_nobody_listed_starts_nothing() {
    for other in ["bot_limit", "channel_message_reaction", ""] {
        let other = Notified {
            notification_type: other.into(),
            ..message()
        };
        assert!(noted(other).await.is_empty());
    }
}
