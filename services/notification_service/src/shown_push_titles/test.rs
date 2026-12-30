use std::sync::Mutex;

use entity_kind::EntityType;
use model_notifications::{
    ChannelMessageReactionMetadata, ChannelReplyMetadata, ChannelType, CommonChannelMetadata,
};
use notification_core::models::{NotificationExtIos, SendNotificationRequestBuilder};
use rox_db_migrator::ROX_DB_MIGRATIONS;
use sqlx::PgPool;

use super::*;

const LIN: &str = "lin.private@example.com";
const GRACE: &str = "grace@example.com";

fn user(email: &str) -> RoxUserIdStr<'static> {
    RoxUserIdStr::parse_from_str(&format!("macro|{email}"))
        .unwrap()
        .into_owned()
}

/// Both have a Rox handle. Lin chose to be written to at it, Grace did not.
async fn people(db: &PgPool) {
    for (email, handle, show) in [(LIN, "lin", true), (GRACE, "gracehandle", false)] {
        sqlx::raw_sql(&format!(
            r#"
            WITH person AS (
                INSERT INTO rox_user (id, username, email, stripe_customer_id)
                VALUES (gen_random_uuid(), '{email}', '{email}', '{email}') RETURNING id
            )
            INSERT INTO "User" (id, email, rox_user_id)
            SELECT 'macro|{email}', '{email}', id FROM person;
            WITH account AS (INSERT INTO accounts (id) VALUES (gen_random_uuid()) RETURNING id),
                 link AS (
                     INSERT INTO account_user_links (account_id, user_profile_id)
                     SELECT id, 'macro|{email}' FROM account
                 ),
                 handle AS (
                     INSERT INTO handles (normalized, owner_kind, account_id, state)
                     SELECT '{handle}', 'account', id, 'active' FROM account
                 )
            INSERT INTO public_profiles (owner_kind, owner_id, show_rox_email)
            SELECT 'account', id, {show} FROM account;
            "#
        ))
        .execute(db)
        .await
        .unwrap();
    }
}

/// Hands out the messages it was given, once.
struct Waiting(Mutex<Vec<IngressQueueMessage>>);

impl NotificationIngressQueue for Waiting {
    async fn publish(&self, message: IngressQueueMessage) -> Result<(), Report> {
        self.0.lock().unwrap().push(message);
        Ok(())
    }

    async fn receive_messages(&self) -> Result<Vec<RawIngressQueueMessage>, Report> {
        let waiting = self.0.lock().unwrap().drain(..).collect::<Vec<_>>();
        Ok(waiting
            .into_iter()
            .map(|body| RawIngressQueueMessage {
                body,
                receipt_handle: String::new(),
            })
            .collect())
    }

    async fn delete_message(&self, _receipt_handle: &str) -> Result<(), Report> {
        Ok(())
    }
}

/// The push title of `notification` after the queue, when `sender` causes it.
async fn title_of<T: NotificationExtIos<NotifData: serde::Serialize> + Clone>(
    db: PgPool,
    sender: &str,
    notification: T,
) -> Result<String, Report> {
    let request = SendNotificationRequestBuilder {
        notification_entity: EntityType::Channel.with_entity_str("a"),
        secondary_notification_entity: None,
        notification,
        sender_id: Some(user(sender)),
        recipient_ids: [user("reader@example.com")].into(),
    }
    .into_request()
    .with_apns();
    let queue = ShownPushTitles::new(Waiting(Mutex::default()), db);
    queue
        .publish(IngressQueueMessage::from_request(&request)?)
        .await?;
    let [message] = queue.receive_messages().await?.try_into().ok().unwrap();
    assert_eq!(
        message.body.request.sender_id(),
        Some(&user(sender)),
        "what is stored keeps the real id"
    );
    Ok(message.body.request.push_title().unwrap().to_owned())
}

fn channel() -> CommonChannelMetadata {
    CommonChannelMetadata {
        channel_type: ChannelType::Team,
        channel_name: "Ideas".to_string(),
    }
}

/// A reaction names its author from the sender.
fn reaction() -> ChannelMessageReactionMetadata {
    ChannelMessageReactionMetadata {
        message_id: "b".to_string(),
        thread_id: None,
        message_content: "hello".to_string(),
        emoji: "👍".to_string(),
        common: channel(),
        sender_profile_picture_url: None,
    }
}

/// A reply names its author from its own metadata.
fn reply(author: &str) -> ChannelReplyMetadata {
    ChannelReplyMetadata {
        thread_id: "a".to_string(),
        message_id: "b".to_string(),
        user_id: Some(user(author)),
        sender_display_name: None,
        message_content: "hello".to_string(),
        has_attachments: false,
        thread_parent_sender_id: None,
        common: channel(),
        sender_profile_picture_url: None,
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_push_names_people_by_the_address_they_show(db: PgPool) {
    people(&db).await;

    let titles = [
        title_of(db.clone(), LIN, reaction()).await.unwrap(),
        title_of(db.clone(), LIN, reply(LIN)).await.unwrap(),
        title_of(db.clone(), GRACE, reaction()).await.unwrap(),
        title_of(db, GRACE, reply(GRACE)).await.unwrap(),
    ];

    assert_eq!(
        titles,
        [
            "lin",
            "Reply from lin",
            "gracehandle",
            "Reply from gracehandle",
        ]
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn messages_wait_while_the_choices_cannot_be_read(db: PgPool) {
    db.close().await;

    assert!(title_of(db, LIN, reaction()).await.is_err());
}
