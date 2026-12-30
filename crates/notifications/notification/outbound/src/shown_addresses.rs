//! Letters and pushes name a person by their Rox address.
//!
//! Producers write a person into subjects, bodies, reply addresses and push
//! titles from their id, which holds their login address or a made-up one. This is the last step every letter
//! and push passes, so the login address of a person with a Rox handle is
//! replaced here, whoever wrote the text, and so is an address made up for an id. Someone without a handle has no
//! address to show: only the part before the "@" stays, as elsewhere in the app.
//!
//! An answer to a letter goes to the person's Rox address only when they chose
//! to be written to at it. For anyone else the letter carries no reply address:
//! theirs is private, and mail to their Rox address may not reach them.
//!
//! A digest letter calls a sender by the first part of the address alone, which
//! no longer reads as an address in the finished text. Its notifications get the
//! ids of the shown addresses before the letter is written.

#[cfg(test)]
mod test;

use std::borrow::Cow;
use std::collections::HashMap;
use std::time::Duration;

use lazy_regex::{Lazy, Regex, regex};
use notification_core::models::android::FCMMessage;
use notification_core::models::apple::{APNSPushNotification, Alert, Aps};
use notification_core::models::email_notification_digest::ports::{
    ClaimResult, DigestBatch, DigestBatcher,
};
use notification_core::models::mobile::MessageAttributes;
use notification_core::models::queue_message::EmailContent;
use notification_core::models::{TaggedContent, UserNotificationRow};
use notification_core::ports::{EmailSender, NotificationSender};
use rootcause::Report;
use rox_user_id::cowlike::CowLike;
use rox_user_id::email::{EmailStr, ReadEmailParts};
use rox_user_id::user_id::RoxUserIdStr;
use serde::Serialize;
use sqlx::PgPool;

/// An address as text carries it.
static ADDRESS: &Lazy<Regex> = regex!(r"[A-Za-z0-9._+'-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+");

/// Replaces hidden login addresses in what is handed to `inner`, and gives it a
/// letter's recipient by the address they sign in with.
///
/// When the addresses can't be read, nothing is sent and the queue retries: a
/// late letter is better than one that names a hidden address.
pub struct ShownAddresses<S> {
    inner: S,
    db: PgPool,
}

impl<S> ShownAddresses<S> {
    /// Wraps `inner`, reading the addresses to show from `db`.
    pub fn new(inner: S, db: PgPool) -> Self {
        Self { inner, db }
    }

    /// What to show for each person `texts` name by an address: the one they
    /// sign in with, or the one their id is made of.
    async fn read(&self, texts: &[Option<&str>]) -> Result<Shown, Report> {
        let addresses = texts
            .iter()
            .flatten()
            .flat_map(|text| ADDRESS.find_iter(text))
            .map(|address| address.as_str().to_lowercase())
            .collect();
        self.read_people(addresses).await
    }

    /// What to show for each person who signs in with one of `addresses`, or
    /// whose id is made of one.
    async fn read_people(&self, mut addresses: Vec<String>) -> Result<Shown, Report> {
        if addresses.is_empty() {
            return Ok(Shown::default());
        }
        addresses.sort_unstable();
        addresses.dedup();
        let profiles: Vec<String> = addresses
            .iter()
            .map(|address| format!("macro|{address}"))
            .collect();
        let rows = sqlx::query_as::<_, (String, Option<String>, Option<String>, Option<bool>)>(
            // An agent's placeholder address stays: it is nobody's. A deleted
            // person has no "User" row left, only the link.
            r#"SELECT link.user_profile_id, person.email, own.address, own.takes_mail
             FROM account_user_links link
             LEFT JOIN "User" person ON person.id = link.user_profile_id
             LEFT JOIN person_rox_addresses own ON own.user_profile_id = link.user_profile_id
             WHERE link.user_profile_id = ANY(ARRAY(
                     SELECT unnest($1::text[])
                     UNION
                     SELECT id FROM "User" WHERE email = ANY($2)
                 ))
               AND link.user_profile_id NOT LIKE '%.invalid'"#,
        )
        .bind(&profiles)
        .bind(&addresses)
        .fetch_all(&self.db)
        .await?;
        let mut shown = HashMap::new();
        for (profile, login, address, takes_mail) in rows {
            let Some(in_id) = profile.strip_prefix("macro|") else {
                continue;
            };
            let in_id = in_id.to_lowercase();
            let person = Person {
                login: login.map_or_else(|| in_id.clone(), |login| login.to_lowercase()),
                own: address.map(|address| RoxAddress {
                    address,
                    takes_mail: takes_mail.unwrap_or(false),
                }),
                reads: false,
            };
            shown.insert(person.login.clone(), person.clone());
            shown.insert(in_id, person);
        }
        Ok(Shown(shown))
    }

    /// Gives each notification, a sender with its metadata, the ids of the
    /// addresses people show. The `reader`'s own id stays.
    pub async fn show_ids(
        &self,
        mut notifications: Vec<(&mut Option<RoxUserIdStr<'static>>, &mut serde_json::Value)>,
        reader: Option<&str>,
    ) -> Result<(), Report> {
        let mut in_ids = Vec::new();
        for (sender, metadata) in &mut notifications {
            in_ids.extend(sender.as_ref().map(|id| id.email_str().to_lowercase()));
            each_text(metadata, &mut |text| {
                if let Ok(id) = RoxUserIdStr::parse_from_str(text) {
                    in_ids.push(id.email_str().to_lowercase());
                }
            });
        }
        let shown = self.read_people(in_ids).await?.read_by(reader);
        for (sender, metadata) in notifications {
            if let Some(id) = sender.as_ref().and_then(|id| shown.write_id(id.as_ref())) {
                *sender = Some(RoxUserIdStr::parse_from_str(&id)?.into_owned());
            }
            each_text(metadata, &mut |text| {
                if let Some(id) = shown.write_id(text) {
                    *text = id;
                }
            });
        }
        Ok(())
    }

    /// The person a letter goes to, by the address they sign in with: their id
    /// may hold another one.
    async fn addressee(
        &self,
        recipient: &RoxUserIdStr<'_>,
    ) -> Result<RoxUserIdStr<'static>, Report> {
        let login = sqlx::query_scalar!(
            r#"SELECT email FROM "User" WHERE id = $1"#,
            recipient.as_ref()
        )
        .fetch_optional(&self.db)
        .await?;
        match login {
            // The address stays out of the error, which is logged.
            Some(login) => RoxUserIdStr::try_from_email(&login)
                .map(|addressee| addressee.into_owned())
                .map_err(|_| rootcause::report!("the account's stored email is not an address")),
            None => Ok(recipient.clone().into_owned()),
        }
    }

    /// The address in the id of the person a device belongs to.
    async fn device_owner(&self, endpoint_arn: &str) -> Result<Option<String>, Report> {
        let owner = sqlx::query_scalar::<_, String>(
            "SELECT user_id FROM notification_user_device_registration WHERE device_endpoint = $1",
        )
        .bind(endpoint_arn)
        .fetch_optional(&self.db)
        .await?;
        Ok(owner.and_then(|id| Some(id.strip_prefix("macro|")?.to_lowercase())))
    }
}

/// A person's Rox address, and whether they chose to be written to at it.
#[derive(Clone)]
struct RoxAddress {
    address: String,
    takes_mail: bool,
}

/// Someone with an account.
#[derive(Clone)]
struct Person {
    /// The lowercase address they sign in with.
    login: String,
    /// Their Rox address, if they have a handle.
    own: Option<RoxAddress>,
    /// Whether the text is for them. They read their own login address.
    reads: bool,
}

/// People by the lowercase address they sign in with and by the one their id is
/// made of. The two are the same for an id made of the login address.
#[derive(Default)]
struct Shown(HashMap<String, Person>);

impl Shown {
    /// Shows the reader their own address: a notice about their mailbox must
    /// name that mailbox.
    fn read_by(mut self, reader: Option<&str>) -> Self {
        let login = reader
            .and_then(|reader| self.0.get(&reader.to_lowercase()))
            .map(|person| person.login.clone());
        if let Some(login) = login {
            for person in self.0.values_mut().filter(|person| person.login == login) {
                person.reads = true;
            }
        }
        self
    }

    fn write<'t>(&self, text: &'t str) -> Cow<'t, str> {
        if self.0.is_empty() {
            return Cow::Borrowed(text);
        }
        ADDRESS.replace_all(text, |found: &lazy_regex::Captures<'_>| {
            let address = &found[0];
            let Some(person) = self.0.get(&address.to_lowercase()) else {
                return address.to_owned();
            };
            if person.reads {
                return if address.eq_ignore_ascii_case(&person.login) {
                    address.to_owned()
                } else {
                    person.login.clone()
                };
            }
            match &person.own {
                Some(own) => own.address.clone(),
                None if address.eq_ignore_ascii_case(&person.login) => {
                    address.split('@').next().unwrap_or_default().to_owned()
                }
                None => person
                    .login
                    .split('@')
                    .next()
                    .unwrap_or_default()
                    .to_owned(),
            }
        })
    }

    /// The user id to write a person's name from, if `id` is a person's and
    /// says something else: made of the address to show, or, for someone
    /// without one, of their login address, of which only the first part is
    /// shown. The reader's own id stays.
    fn write_id(&self, id: &str) -> Option<String> {
        let in_id = id.strip_prefix("macro|")?.to_lowercase();
        let person = self.0.get(&in_id).filter(|person| !person.reads)?;
        match &person.own {
            Some(own) => Some(format!("macro|{}", own.address)),
            None => (person.login != in_id).then(|| format!("macro|{}", person.login)),
        }
    }

    /// Where an answer meant for `address` goes, if anywhere.
    fn reply_to(&self, address: &EmailStr<'static>) -> Result<Option<EmailStr<'static>>, Report> {
        let Some(person) = self.0.get(&address.0.email_str().to_lowercase()) else {
            return Ok(Some(address.clone()));
        };
        let to = match &person.own {
            _ if person.reads => &person.login,
            Some(own) if own.takes_mail => &own.address,
            _ => return Ok(None),
        };
        Ok(Some(EmailStr::parse_from_str(to)?.into_owned()))
    }

    fn write_optional(&self, text: Option<&String>) -> Option<String> {
        text.map(|text| self.write(text).into_owned())
    }
}

impl<S: EmailSender> EmailSender for ShownAddresses<S> {
    async fn send_email(
        &self,
        recipient: RoxUserIdStr<'_>,
        notification_type: &str,
        content: &EmailContent,
    ) -> Result<(), Report> {
        let shown = self
            .read(&[
                Some(&content.subject),
                Some(&content.body),
                content.text.as_deref(),
                content.from_name.as_deref(),
                content.reply_to.as_ref().map(|to| to.0.email_str()),
            ])
            .await?
            .read_by(Some(recipient.email_part().email_str()));
        let addressee = self.addressee(&recipient).await?;
        if shown.0.is_empty() {
            return self
                .inner
                .send_email(addressee, notification_type, content)
                .await;
        }
        let reply_to = match &content.reply_to {
            Some(address) => shown.reply_to(address)?,
            None => None,
        };
        let content = EmailContent {
            subject: shown.write(&content.subject).into_owned(),
            body: shown.write(&content.body).into_owned(),
            text: shown.write_optional(content.text.as_ref()),
            from_name: shown.write_optional(content.from_name.as_ref()),
            reply_to,
            send_key: content.send_key,
        };
        self.inner
            .send_email(addressee, notification_type, &content)
            .await
    }
}

impl<S: NotificationSender> NotificationSender for ShownAddresses<S> {
    async fn send_ios_push_notification<T: Serialize + Send + Sync>(
        &self,
        endpoint_arn: &str,
        notification: &APNSPushNotification<T>,
        attributes: &MessageAttributes,
    ) -> Result<String, Report> {
        let alert = notification.aps.alert.as_ref();
        let shown = match alert {
            Some(Alert::Simple(text)) => self.read(&[Some(text)]).await?,
            Some(Alert::Dictionary(alert)) => {
                self.read(&[
                    alert.title.as_deref(),
                    alert.subtitle.as_deref(),
                    alert.body.as_deref(),
                ])
                .await?
            }
            None => Shown::default(),
        };
        if shown.0.is_empty() {
            return self
                .inner
                .send_ios_push_notification(endpoint_arn, notification, attributes)
                .await;
        }
        let shown = shown.read_by(self.device_owner(endpoint_arn).await?.as_deref());
        let alert = alert.cloned().map(|alert| match alert {
            Alert::Simple(text) => Alert::Simple(shown.write(&text).into_owned()),
            Alert::Dictionary(mut alert) => {
                alert.title = shown.write_optional(alert.title.as_ref());
                alert.subtitle = shown.write_optional(alert.subtitle.as_ref());
                alert.body = shown.write_optional(alert.body.as_ref());
                Alert::Dictionary(alert)
            }
        });
        let notification = APNSPushNotification {
            aps: Aps {
                alert,
                ..notification.aps.clone()
            },
            push_notification_data: &notification.push_notification_data,
        };
        self.inner
            .send_ios_push_notification(endpoint_arn, &notification, attributes)
            .await
    }

    async fn send_android_push_notification<T: Serialize + Send + Sync>(
        &self,
        endpoint_arn: &str,
        notification: &FCMMessage<T>,
        attributes: &MessageAttributes,
    ) -> Result<String, Report> {
        let shown = self
            .read(&[notification.title.as_deref(), notification.body.as_deref()])
            .await?
            .read_by(Some(notification.recipient_id.email_part().email_str()));
        if shown.0.is_empty() {
            return self
                .inner
                .send_android_push_notification(endpoint_arn, notification, attributes)
                .await;
        }
        let notification = FCMMessage {
            recipient_id: notification.recipient_id.clone(),
            title: shown.write_optional(notification.title.as_ref()),
            body: shown.write_optional(notification.body.as_ref()),
            identifier: notification.identifier.clone(),
            data: &notification.data,
        };
        self.inner
            .send_android_push_notification(endpoint_arn, &notification, attributes)
            .await
    }
}

/// Calls `f` on every text in `value`, at any depth.
fn each_text(value: &mut serde_json::Value, f: &mut impl FnMut(&mut String)) {
    match value {
        serde_json::Value::String(text) => f(text),
        serde_json::Value::Array(items) => items.iter_mut().for_each(|item| each_text(item, f)),
        serde_json::Value::Object(fields) => {
            fields.values_mut().for_each(|field| each_text(field, f));
        }
        _ => {}
    }
}

impl<D: DigestBatcher> DigestBatcher for ShownAddresses<D> {
    async fn add_to_digest(
        &self,
        notification: &UserNotificationRow<serde_json::Value>,
        send_after: Duration,
    ) -> Result<(), Report> {
        self.inner.add_to_digest(notification, send_after).await
    }

    /// The claimed notifications are only read to write the letter, so their
    /// ids can change; what is stored keeps the real ones.
    async fn claim_ready_digest(&self) -> Result<ClaimResult<DigestBatch>, Report> {
        let batch = match self.inner.claim_ready_digest().await? {
            ClaimResult::Ready(batch) => batch,
            other => return Ok(other),
        };
        let mut notifications: Vec<UserNotificationRow<serde_json::Value>> = batch
            .notifications
            .into_iter()
            .map(|notification| notification.map(TaggedContent::into_content))
            .collect();

        let people = notifications
            .iter_mut()
            .map(|row| (&mut row.sender_id, &mut row.notification_metadata))
            .collect();
        self.show_ids(people, Some(batch.user_id.email_part().email_str()))
            .await?;
        Ok(ClaimResult::Ready(DigestBatch {
            user_id: batch.user_id,
            notifications: notifications
                .into_iter()
                .map(UserNotificationRow::into_tagged)
                .collect(),
        }))
    }
}
