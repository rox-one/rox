use std::sync::Mutex;

use notification_core::models::mobile::PushType;
use rox_db_migrator::ROX_DB_MIGRATIONS;
use serde_json::json;

use super::*;

const LIN: &str = "lin.private@example.com";
const GRACE: &str = "grace@example.com";

/// Keeps what would have been sent.
#[derive(Default)]
struct Sent {
    letters: Mutex<Vec<EmailContent>>,
    pushes: Mutex<Vec<(Option<String>, Option<String>)>>,
}

impl EmailSender for &'static Sent {
    async fn send_email(
        &self,
        _recipient: RoxUserIdStr<'_>,
        _notification_type: &str,
        content: &EmailContent,
    ) -> Result<(), Report> {
        self.letters.lock().unwrap().push(content.clone());
        Ok(())
    }
}

impl NotificationSender for &'static Sent {
    async fn send_ios_push_notification<T: Serialize + Send + Sync>(
        &self,
        _endpoint_arn: &str,
        notification: &APNSPushNotification<T>,
        _attributes: &MessageAttributes,
    ) -> Result<String, Report> {
        let Some(Alert::Dictionary(alert)) = notification.aps.alert.clone() else {
            panic!("a push with a title");
        };
        self.pushes.lock().unwrap().push((alert.title, alert.body));
        Ok(String::new())
    }

    async fn send_android_push_notification<T: Serialize + Send + Sync>(
        &self,
        _endpoint_arn: &str,
        notification: &FCMMessage<T>,
        _attributes: &MessageAttributes,
    ) -> Result<String, Report> {
        self.pushes
            .lock()
            .unwrap()
            .push((notification.title.clone(), notification.body.clone()));
        Ok(String::new())
    }
}

/// Both have a Rox address. Lin chose to be written to at it, Grace did not.
async fn people(db: &PgPool) {
    for (email, handle, show) in [(LIN, "lin", true), (GRACE, "grace", false)] {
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
                 ),
                 mailbox AS (
                     INSERT INTO rox_mailboxes (account_id, handle, state, inbound_ready)
                     SELECT id, '{handle}', 'inbound_ready', true FROM account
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

fn user(email: &str) -> RoxUserIdStr<'static> {
    RoxUserIdStr::parse_from_str(&format!("macro|{email}"))
        .unwrap()
        .into_owned()
}

fn letter() -> EmailContent {
    EmailContent {
        subject: format!("{LIN} invited you"),
        body: format!("<a href=\"mailto:Lin.Private@Example.com\">{LIN}</a> and {GRACE}"),
        text: Some(format!("Write to {LIN}.")),
        from_name: Some(LIN.to_owned()),
        reply_to: Some(EmailStr::parse_from_str(LIN).unwrap().into_owned()),
        send_key: None,
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_letter_never_names_a_hidden_address(db: PgPool) {
    people(&db).await;
    let sent: &'static Sent = Box::leak(Box::default());

    ShownAddresses::new(sent, db)
        .send_email(user(GRACE), "team_invite", &letter())
        .await
        .unwrap();

    let letters = sent.letters.lock().unwrap();
    let [content] = letters.as_slice() else {
        panic!("one letter");
    };
    assert_eq!(content.subject, "lin@rox.one invited you");
    assert_eq!(
        content.body,
        format!("<a href=\"mailto:lin@rox.one\">lin@rox.one</a> and {GRACE}"),
        "a reader's own address stays as it is"
    );
    assert_eq!(content.text.as_deref(), Some("Write to lin@rox.one."));
    assert_eq!(content.from_name.as_deref(), Some("lin@rox.one"));
    assert_eq!(
        content.reply_to.as_ref().map(|to| to.0.email_str()),
        Some("lin@rox.one")
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn an_answer_never_goes_to_a_rox_address_that_takes_no_mail(db: PgPool) {
    people(&db).await;
    let sent: &'static Sent = Box::leak(Box::default());
    let content = EmailContent {
        subject: format!("{GRACE} invited you"),
        reply_to: Some(EmailStr::parse_from_str(GRACE).unwrap().into_owned()),
        ..letter()
    };

    ShownAddresses::new(sent, db)
        .send_email(user(LIN), "team_invite", &content)
        .await
        .unwrap();

    let letters = sent.letters.lock().unwrap();
    assert_eq!(letters[0].subject, "grace@rox.one invited you");
    assert!(
        letters[0].reply_to.is_none(),
        "neither the private address nor one that may not reach her"
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn someone_without_a_handle_is_named_without_their_address(db: PgPool) {
    people(&db).await;
    sqlx::query("DELETE FROM handles WHERE normalized = 'lin'")
        .execute(&db)
        .await
        .unwrap();
    let sent: &'static Sent = Box::leak(Box::default());

    ShownAddresses::new(sent, db)
        .send_email(user(GRACE), "team_invite", &letter())
        .await
        .unwrap();

    let letters = sent.letters.lock().unwrap();
    assert_eq!(letters[0].subject, "lin.private invited you");
    assert_eq!(letters[0].from_name.as_deref(), Some("lin.private"));
    assert!(letters[0].reply_to.is_none());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_person_still_reads_their_own_address(db: PgPool) {
    people(&db).await;
    let sent: &'static Sent = Box::leak(Box::default());

    ShownAddresses::new(sent, db)
        .send_email(user(LIN), "mailbox_notice", &letter())
        .await
        .unwrap();

    assert_eq!(
        sent.letters.lock().unwrap()[0].subject,
        format!("{LIN} invited you")
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_push_never_names_a_hidden_address(db: PgPool) {
    people(&db).await;
    let sent: &'static Sent = Box::leak(Box::default());
    let push = FCMMessage {
        recipient_id: user(GRACE),
        title: Some(LIN.to_owned()),
        body: Some(format!("{LIN} mentioned you")),
        identifier: "push".to_owned(),
        data: (),
    };
    let attributes = MessageAttributes {
        push_type: PushType::Alert,
        collapse_key: "push".to_owned(),
    };

    ShownAddresses::new(sent, db)
        .send_android_push_notification("device", &push, &attributes)
        .await
        .unwrap();

    assert_eq!(
        *sent.pushes.lock().unwrap(),
        vec![(
            Some("lin@rox.one".to_owned()),
            Some("lin@rox.one mentioned you".to_owned())
        )]
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn nothing_is_sent_while_the_choices_cannot_be_read(db: PgPool) {
    let sent: &'static Sent = Box::leak(Box::default());
    let letters = ShownAddresses::new(sent, db.clone());
    db.close().await;

    let result = letters
        .send_email(user(GRACE), "team_invite", &letter())
        .await;

    assert!(result.is_err());
    assert!(sent.letters.lock().unwrap().is_empty());
}

/// Hands out one digest: Lin mentioned Grace.
struct OneDigest(&'static str);

impl DigestBatcher for OneDigest {
    async fn add_to_digest(
        &self,
        _notification: &UserNotificationRow<serde_json::Value>,
        _send_after: Duration,
    ) -> Result<(), Report> {
        Ok(())
    }

    async fn claim_ready_digest(&self) -> Result<ClaimResult<DigestBatch>, Report> {
        let row: UserNotificationRow<serde_json::Value> = serde_json::from_value(json!({
            "owner_id": format!("macro|{}", self.0),
            "id": uuid::Uuid::nil(),
            "notification_event_type": "channel_message_reply",
            "entity_id": "a",
            "entity_type": "channel",
            "sent": true,
            "state": "unseen",
            "created_at": "2026-12-28T00:00:00Z",
            "updated_at": "2026-12-28T00:00:00Z",
            "viewed_at": null,
            "deleted_at": null,
            "notification_metadata": {
                "userId": format!("macro|{LIN}"),
                "text": "lin.private wrote to macro|nobody",
                "people": [{ "id": format!("macro|{GRACE}") }, { "id": format!("macro|{LIN}") }],
            },
            "sender_id": format!("macro|{LIN}"),
        }))?;
        Ok(ClaimResult::Ready(DigestBatch {
            user_id: user(self.0),
            notifications: vec![row.into_tagged()],
        }))
    }
}

async fn claimed(db: PgPool, reader: &'static str) -> Result<(String, serde_json::Value), Report> {
    let digests = ShownAddresses::new(OneDigest(reader), db);
    let ClaimResult::Ready(batch) = digests.claim_ready_digest().await? else {
        panic!("a digest");
    };
    assert_eq!(batch.user_id, user(reader));
    let [row] = batch.notifications.try_into().expect("one notification");
    assert_eq!(
        row.notification_metadata.tag().as_ref(),
        "channel_message_reply"
    );
    Ok((
        row.sender_id.expect("a sender").to_string(),
        row.notification_metadata.into_content(),
    ))
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_digest_is_written_from_the_ids_people_show(db: PgPool) {
    people(&db).await;

    let (sender, metadata) = claimed(db, GRACE).await.unwrap();

    assert_eq!(sender, "macro|lin@rox.one");
    assert_eq!(
        metadata,
        json!({
            "userId": "macro|lin@rox.one",
            "text": "lin.private wrote to macro|nobody",
            "people": [{ "id": format!("macro|{GRACE}") }, { "id": "macro|lin@rox.one" }],
        }),
        "the words of a message stay as they are"
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_digest_keeps_its_readers_own_id(db: PgPool) {
    people(&db).await;

    let (sender, _) = claimed(db, LIN).await.unwrap();

    assert_eq!(sender, format!("macro|{LIN}"));
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn no_digest_is_written_while_the_choices_cannot_be_read(db: PgPool) {
    db.close().await;

    assert!(claimed(db, GRACE).await.is_err());
}
