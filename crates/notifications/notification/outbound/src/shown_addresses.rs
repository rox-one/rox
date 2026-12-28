//! Letters and pushes name a person by the address they chose to show.
//!
//! A person's id is their login address, so producers write it into subjects,
//! bodies, reply addresses and push titles. This is the last step every letter
//! and push passes, so the login address of a person who is shown by their Rox
//! address is replaced here, whoever wrote the text.

#[cfg(test)]
mod test;

use std::borrow::Cow;
use std::collections::HashMap;

use lazy_regex::{Lazy, Regex, regex};
use notification_core::models::android::FCMMessage;
use notification_core::models::apple::{APNSPushNotification, Alert, Aps};
use notification_core::models::mobile::MessageAttributes;
use notification_core::models::queue_message::EmailContent;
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
        let mut profiles: Vec<String> = texts
            .iter()
            .flatten()
            .flat_map(|text| ADDRESS.find_iter(text))
            .map(|address| format!("macro|{}", address.as_str().to_lowercase()))
            .collect();
        if profiles.is_empty() {
            return Ok(Shown::default());
        }
        profiles.sort_unstable();
        profiles.dedup();
        let rows = sqlx::query_as::<_, (String, String)>(
            "SELECT user_profile_id, address FROM person_shown_addresses
             WHERE user_profile_id = ANY($1)",
        )
        .bind(&profiles)
        .fetch_all(&self.db)
        .await?;
        Ok(Shown(
            rows.into_iter()
                .filter_map(|(profile, address)| {
                    Some((profile.strip_prefix("macro|")?.to_owned(), address))
                })
                .collect(),
        ))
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

/// The address to show, by lowercase login address.
#[derive(Default)]
struct Shown(HashMap<String, String>);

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
            self.0
                .get(&found[0].to_lowercase())
                .cloned()
                .unwrap_or_else(|| found[0].to_owned())
        })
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
            Some(address) => {
                Some(EmailStr::parse_from_str(&shown.write(address.0.email_str()))?.into_owned())
            }
            None => None,
        };
        let content = EmailContent {
            subject: shown.write(&content.subject).into_owned(),
            body: shown.write(&content.body).into_owned(),
            text: shown.write_optional(content.text.as_ref()),
            from_name: shown.write_optional(content.from_name.as_ref()),
            reply_to,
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
