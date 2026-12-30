//! Letters and pushes name a person by their Rox address.
//!
//! A person's id is their login address, so producers write it into subjects,
//! bodies, reply addresses and push titles. This is the last step every letter
//! and push passes, so the login address of a person with a Rox handle is
//! replaced here, whoever wrote the text. Someone without a handle has no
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

/// Replaces hidden login addresses in what is handed to `inner`.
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

    /// The address to show for each hidden login address in `texts`.
    async fn read(&self, texts: &[Option<&str>]) -> Result<Shown, Report> {
        let profiles = texts
            .iter()
            .flatten()
            .flat_map(|text| ADDRESS.find_iter(text))
            .map(|address| format!("macro|{}", address.as_str().to_lowercase()))
            .collect();
        self.read_profiles(profiles).await
    }

    /// The address to show for each of `profiles` that hides its login address.
    async fn read_profiles(&self, mut profiles: Vec<String>) -> Result<Shown, Report> {
        if profiles.is_empty() {
            return Ok(Shown::default());
        }
        profiles.sort_unstable();
        profiles.dedup();
        let rows = sqlx::query_as::<_, (String, Option<String>, Option<bool>)>(
            // An agent's placeholder address stays: it is nobody's.
            "SELECT link.user_profile_id, own.address, own.takes_mail
             FROM account_user_links link
             LEFT JOIN person_rox_addresses own ON own.user_profile_id = link.user_profile_id
             WHERE link.user_profile_id = ANY($1) AND link.user_profile_id NOT LIKE '%.invalid'",
        )
        .bind(&profiles)
        .fetch_all(&self.db)
        .await?;
        Ok(Shown(
            rows.into_iter()
                .filter_map(|(profile, address, takes_mail)| {
                    let login = profile.strip_prefix("macro|")?.to_owned();
                    let own = address.map(|address| RoxAddress {
                        address,
                        takes_mail: takes_mail.unwrap_or(false),
                    });
                    Some((login, own))
                })
                .collect(),
        ))
    }

    /// Gives each notification, a sender with its metadata, the ids of the
    /// addresses people show. The `reader`'s own id stays.
    pub async fn show_ids(
        &self,
        mut notifications: Vec<(&mut Option<RoxUserIdStr<'static>>, &mut serde_json::Value)>,
        reader: Option<&str>,
    ) -> Result<(), Report> {
        let mut profiles = Vec::new();
        for (sender, metadata) in &mut notifications {
            profiles.extend(sender.as_ref().map(|id| id.to_string()));
            each_text(metadata, &mut |text| {
                if RoxUserIdStr::parse_from_str(text).is_ok() {
                    profiles.push(text.to_lowercase());
                }
            });
        }
        let shown = self.read_profiles(profiles).await?.except(reader);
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

    /// The login address of the person a device belongs to.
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
struct RoxAddress {
    address: String,
    takes_mail: bool,
}

/// The Rox address of each person, if they have a handle, by lowercase login
/// address.
#[derive(Default)]
struct Shown(HashMap<String, Option<RoxAddress>>);

impl Shown {
    /// Leaves the reader's own address as it is: a notice about their mailbox
    /// must name that mailbox.
    fn except(mut self, reader: Option<&str>) -> Self {
        if let Some(reader) = reader {
            self.0.remove(&reader.to_lowercase());
        }
        self
    }

    fn write<'t>(&self, text: &'t str) -> Cow<'t, str> {
        if self.0.is_empty() {
            return Cow::Borrowed(text);
        }
        ADDRESS.replace_all(text, |found: &lazy_regex::Captures<'_>| {
            let login = &found[0];
            match self.0.get(&login.to_lowercase()) {
                None => login.to_owned(),
                Some(Some(own)) => own.address.clone(),
                Some(None) => login.split('@').next().unwrap_or_default().to_owned(),
            }
        })
    }

    /// The user id made of the address to show, if `id` is a person's who hides
    /// their login address.
    fn write_id(&self, id: &str) -> Option<String> {
        let own = self
            .0
            .get(&id.strip_prefix("macro|")?.to_lowercase())?
            .as_ref()?;
        Some(format!("macro|{}", own.address))
    }

    /// Where an answer meant for `address` goes, if anywhere.
    fn reply_to(&self, address: &EmailStr<'static>) -> Result<Option<EmailStr<'static>>, Report> {
        match self.0.get(&address.0.email_str().to_lowercase()) {
            None => Ok(Some(address.clone())),
            Some(Some(own)) if own.takes_mail => {
                Ok(Some(EmailStr::parse_from_str(&own.address)?.into_owned()))
            }
            Some(_) => Ok(None),
        }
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
            .except(Some(recipient.email_part().email_str()));
        if shown.0.is_empty() {
            return self
                .inner
                .send_email(recipient, notification_type, content)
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
            .send_email(recipient, notification_type, &content)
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
        let shown = shown.except(self.device_owner(endpoint_arn).await?.as_deref());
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
            .except(Some(notification.recipient_id.email_part().email_str()));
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
