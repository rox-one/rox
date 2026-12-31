//! Egress service for delivering notifications.
//!
//! This service handles the worker-facing side of notifications:
//! consuming from the queue and delivering via realtime, push, and email.

use crate::models::android::FCMMessage;
use crate::models::apple::{APNSPushNotification, Alert};
use crate::models::email_notification_digest::ports::{
    ClaimResult, DigestBatch, DigestBatcher, MessageId, NotificationSendChecker,
};
use crate::models::email_notification_digest::{
    BulkDigestEgressStateMachine, ResumeMachineBRequest,
};
use crate::models::mobile::{MessageAttributes, PushEndpointUnavailable, PushType};
use crate::models::queue_message::{
    APNSTargets, ConnGatewayNotification, DeliveryFailure, DeliverySuccess, EmailCreateBundle,
    EmailNotification, NotificationChannel, QueueMessage, RawQueueMessage, SenderLimit,
};
use crate::models::{
    ACCOUNT_MANAGER_NOTICE_EVENT_TYPE, NotificationExtEmail, NotificationTypeName, RateLimitConfig,
    RateLimitKey, TEAM_MEMBER_JOINED_EVENT_TYPE,
};
use crate::ports::{
    EmailSender, NotificationEgress, NotificationQueue, NotificationRepository, NotificationSender,
    RateLimitService, RealtimeSender,
};
use chrono::{DateTime, NaiveTime, Utc};
use cowlike::CowLike;
use either::Either;
use futures::stream::{FuturesUnordered, StreamExt};
use rate_limit_core::RateLimitOk;
use rootcause::prelude::ResultExt;
use rootcause::{Report, report};
use rox_user_id::user_id::RoxUserIdStr;
use std::collections::HashSet;
use std::time::Duration;

/// Maximum time to wait for a single notification delivery before timing out.
pub(crate) const DELIVERY_TIMEOUT: Duration = Duration::from_secs(15);

/// Maximum time to ask whether the recipient turned an email off. With [`DELIVERY_TIMEOUT`]
/// it leaves an email time to give its rate limit tickets back.
const OPT_OUT_TIMEOUT: Duration = Duration::from_secs(5);

/// How long an email that could not be sent waits before each next try. They grow because a
/// mail provider counts every try, also for an address it always refuses.
pub(crate) const EMAIL_RETRY_DELAYS: [Duration; 6] = [
    Duration::from_mins(5),
    Duration::from_mins(15),
    Duration::from_hours(1),
    Duration::from_hours(3),
    Duration::from_hours(6),
    Duration::from_hours(10),
];

/// The last try comes this long before an email is too old to send.
const LAST_TRY_MARGIN: Duration = Duration::from_mins(5);

/// The wait after a failed try of an email of this `age`, or `None` when it is to be given up.
///
/// Only the age ends an email. `receives` counts every time the queue handed it out, also
/// when it was not tried (the daily limit, a crash), so it only picks the wait.
pub(crate) fn email_retry_delay(receives: u32, age: Option<chrono::Duration>) -> Option<Duration> {
    let failed_before = usize::try_from(receives.saturating_sub(1)).unwrap_or(usize::MAX);
    let planned = EMAIL_RETRY_DELAYS.get(failed_before).copied();
    let Some(age) = age else {
        // Without an age nothing else would ever end it.
        return planned;
    };
    let [first, .., longest] = EMAIL_RETRY_DELAYS;
    let until_last_try = (EMAIL_MAX_AGE - age)
        .to_std()
        .unwrap_or_default()
        .saturating_sub(LAST_TRY_MARGIN);
    (until_last_try >= first).then(|| planned.unwrap_or(longest).min(until_last_try))
}

/// An email queued longer than this is dropped: its news is old and its links may be dead.
pub(crate) const EMAIL_MAX_AGE: chrono::Duration = chrono::Duration::hours(24);

/// The longest one wait in the queue: SQS keeps a message hidden for at most 12 hours.
const MAX_DEFERRAL: Duration = Duration::from_hours(11);

/// What this deployment lets out as email, whoever it is from or for.
#[derive(Debug, Clone)]
pub struct EmailPolicy {
    /// Most tries to send an email in one UTC day, the day mail providers count by. A failed
    /// try counts too, as it can use up the provider's quota. Security notices are counted
    /// but never held back.
    pub per_day: u64,
    /// Notification types whose emails are dropped unsent.
    pub types_off: HashSet<String>,
}

impl EmailPolicy {
    /// No daily limit, and every type is sent.
    pub fn unlimited() -> Self {
        Self {
            per_day: u64::MAX,
            types_off: HashSet::new(),
        }
    }
}

/// The counter of one UTC day's emails.
pub(crate) fn daily_email_key(now: DateTime<Utc>) -> RateLimitKey {
    RateLimitKey::builder(&"notification_emails_per_day")
        .append(&now.date_naive().to_string())
        .finish()
}

/// How long an email over the daily limit waits: until just after the UTC day ends, or as
/// long as the queue allows.
pub(crate) fn wait_for_next_day(now: DateTime<Utc>) -> Duration {
    let since_midnight = now.time() - NaiveTime::MIN;
    let left = chrono::Duration::days(1) - since_midnight + chrono::Duration::minutes(1);
    left.to_std().unwrap_or(MAX_DEFERRAL).min(MAX_DEFERRAL)
}

/// Wraps a single mobile push notification send for the bulk-digest state machine.
///
/// The state machine calls [`NotificationSendChecker::send_notification`] to perform the actual
/// push delivery, then records the SNS message ID or queues for batch email on failure.
struct MobilePushSend<'a, M> {
    mobile: &'a M,
    endpoint_arn: &'a str,
    notif: MobilePayload<'a>,
    attributes: &'a MessageAttributes,
}

impl<M: NotificationSender> NotificationSendChecker for MobilePushSend<'_, M> {
    type Ok = String;
    type Err = Report;

    async fn send_notification(self) -> Result<String, Report> {
        match self.notif {
            MobilePayload::Ios(notif) => {
                self.mobile
                    .send_ios_push_notification(self.endpoint_arn, notif, self.attributes)
                    .await
            }
            MobilePayload::Android(notif) => {
                self.mobile
                    .send_android_push_notification(self.endpoint_arn, notif, self.attributes)
                    .await
            }
        }
    }

    fn extract_message_id(res: &String) -> MessageId {
        MessageId(res.clone())
    }
}

#[derive(Clone, Copy)]
enum MobilePayload<'a> {
    Ios(&'a APNSPushNotification<serde_json::Value>),
    Android(&'a FCMMessage<serde_json::Value>),
}

impl MobilePayload<'_> {
    fn success(self) -> DeliverySuccess {
        match self {
            Self::Ios(_) => DeliverySuccess::Ios,
            Self::Android(_) => DeliverySuccess::Android,
        }
    }
}

fn android_notification(
    apns: &APNSTargets<serde_json::Value>,
    recipient_id: RoxUserIdStr<'static>,
    localized_title: Option<&str>,
) -> FCMMessage<serde_json::Value> {
    let data = apns.notif.push_notification_data.clone();
    let identifier = apns.attributes.collapse_key.clone();
    if matches!(apns.attributes.push_type, PushType::Background) {
        return FCMMessage::clear(identifier, data, recipient_id);
    }
    let (mut title, body) = match &apns.notif.aps.alert {
        Some(Alert::Simple(body)) => (String::new(), body.clone()),
        Some(Alert::Dictionary(alert)) => (
            [
                localized_title.or(alert.title.as_deref()),
                alert.subtitle.as_deref(),
            ]
            .into_iter()
            .flatten()
            .filter(|text| !text.trim().is_empty())
            .collect::<Vec<_>>()
            .join(" — "),
            alert.body.clone().unwrap_or_default(),
        ),
        None => (String::new(), String::new()),
    };
    // Android rejects visible pushes without text. Keep silent clears above
    // separate from alerts whose source payload omitted display content.
    if title.trim().is_empty() && body.trim().is_empty() {
        title = "New notification".to_owned();
    }
    let mut message = FCMMessage::notification(title, body, identifier, data, recipient_id);
    fit_payload(&mut message, &[|m| m.body.as_mut(), |m| m.title.as_mut()]);
    message
}

/// The payload for one recipient, under the title in their language when there is one.
fn ios_notification(
    apns: &APNSPushNotification<serde_json::Value>,
    recipient_id: &RoxUserIdStr<'_>,
    localized_title: Option<&str>,
) -> APNSPushNotification<serde_json::Value> {
    let mut notification = apns.clone();
    if let Some(data) = notification.push_notification_data.as_object_mut() {
        data.insert("recipientId".into(), recipient_id.as_ref().into());
    }
    if let Some(title) = localized_title
        && let Some(Alert::Dictionary(alert)) = &mut notification.aps.alert
    {
        alert.title = Some(title.to_owned());
    }
    fit_payload(
        &mut notification,
        &[
            |n| match n.aps.alert.as_mut()? {
                Alert::Simple(body) => Some(body),
                Alert::Dictionary(alert) => alert.body.as_mut(),
            },
            |n| match n.aps.alert.as_mut()? {
                Alert::Simple(_) => None,
                Alert::Dictionary(alert) => alert.subtitle.as_mut(),
            },
            |n| match n.aps.alert.as_mut()? {
                Alert::Simple(_) => None,
                Alert::Dictionary(alert) => alert.title.as_mut(),
            },
        ],
    );
    notification
}

/// Largest push payload we send, in serialized JSON bytes. APNS refuses
/// payloads over 4096 bytes and FCM messages over 4096 bytes; the margin
/// covers what SNS and the outbound adapter add.
pub(crate) const PUSH_MAX_BYTES: usize = 3_900;

/// A field of a push payload's visible text, which may be shortened to fit.
type TextField<T> = fn(&mut T) -> Option<&mut String>;

/// Shortens a push payload's visible text, in the order of `fields`, until it
/// serializes to at most [`PUSH_MAX_BYTES`]. Each cut ends on a char boundary
/// with "…"; navigation and other data fields are never touched.
fn fit_payload<T: serde::Serialize>(payload: &mut T, fields: &[TextField<T>]) {
    let original = serialized_len(payload);
    if original <= PUSH_MAX_BYTES {
        return;
    }
    for field in fields {
        loop {
            let over = serialized_len(payload).saturating_sub(PUSH_MAX_BYTES);
            if over == 0 {
                tracing::info!(original, "shortened push payload to fit");
                return;
            }
            let Some(text) = field(payload).filter(|text| !text.is_empty()) else {
                break;
            };
            shorten(text, over);
        }
    }
    tracing::warn!(
        original,
        "push payload still too large after shortening its text"
    );
}

fn serialized_len<T: serde::Serialize>(payload: &T) -> usize {
    serde_json::to_vec(payload).map_or(0, |bytes| bytes.len())
}

/// Shortens `text` so its JSON encoding is at least `over` bytes smaller,
/// ending it with "…", or empties it.
fn shorten(text: &mut String, over: usize) {
    const ELLIPSIS: char = '…';
    let needed = over + ELLIPSIS.len_utf8();
    let mut removed = 0;
    let cut = text.char_indices().rev().find_map(|(index, ch)| {
        removed += json_len(ch);
        (removed >= needed).then_some(index)
    });
    match cut {
        Some(keep) if keep > 0 => {
            text.truncate(keep);
            text.push(ELLIPSIS);
        }
        _ => text.clear(),
    }
}

/// Bytes `ch` takes inside a JSON string, as serde_json writes it.
fn json_len(ch: char) -> usize {
    match ch {
        '"' | '\\' | '\n' | '\r' | '\t' | '\u{08}' | '\u{0c}' => 2,
        ch if ch < ' ' => 6,
        ch => ch.len_utf8(),
    }
}

#[cfg(test)]
mod test;

/// Service for delivering notifications (egress side).
///
/// Handles consuming from queue and delivering via realtime, push, and email.
pub struct NotificationEgressService<Q, N, RT, M, E, R, S, D> {
    /// Queue for receiving notification messages.
    pub queue: Q,
    /// Notification repository for DB operations.
    pub repository: N,
    /// Realtime notification sender.
    pub realtime: RT,
    /// Mobile push sender (APNS/FCM).
    pub mobile: M,
    /// Email sender.
    pub email: E,
    /// Rate limiter.
    pub rate_limiter: R,
    /// Bulk digest egress state machine.
    pub state_machine: S,
    /// Digest batcher for claiming ready email digests.
    pub digest_batcher: D,
    /// The daily limit and the types that are off, for all email.
    pub email_policy: EmailPolicy,
}

impl<Q, N, RT, M, E, R, S, D> NotificationEgressService<Q, N, RT, M, E, R, S, D>
where
    Q: NotificationQueue,
    N: NotificationRepository,
    RT: RealtimeSender,
    M: NotificationSender,
    E: EmailSender,
    R: RateLimitService,
    S: BulkDigestEgressStateMachine,
    D: DigestBatcher,
{
    /// Deliver a notification from a queue message.
    ///
    /// Processes the delivery chain, attempting each channel and falling back
    /// on failure. Returns a list of results for each delivery attempt.
    ///
    /// If a rate limit is configured and exceeded, returns an empty list (no delivery).
    #[tracing::instrument(ret, skip_all, fields(message_type = message.message_type(), notification_id = tracing::field::Empty))]
    pub async fn deliver_notification(
        &self,
        message: QueueMessage<'static, serde_json::Value, serde_json::Value>,
    ) -> Vec<Result<DeliverySuccess, Report<DeliveryFailure>>> {
        message.link_delivery_trace();
        let access_request = message.message_type() == "entity_access_requested";
        let message_type = message.message_type().to_owned();
        let content = message.into_inner();
        if message_type == TEAM_MEMBER_JOINED_EVENT_TYPE {
            let notification_id = match &content {
                NotificationChannel::ConnGateway(conn) => Some(conn.notif.notification_id),
                NotificationChannel::Ios(apns) => apns
                    .notif
                    .push_notification_data
                    .get("notificationId")
                    .and_then(serde_json::Value::as_str)
                    .and_then(|id| uuid::Uuid::parse_str(id).ok()),
                NotificationChannel::Email(_) => None,
            };
            if let Some(notification_id) = notification_id {
                tracing::Span::current()
                    .record("notification_id", tracing::field::display(notification_id));
            }
        }

        if access_request {
            let notification_id = match &content {
                NotificationChannel::ConnGateway(conn) => conn.notif.notification_id,
                NotificationChannel::Ios(apns) => {
                    match serde_json::from_value::<crate::models::apple::PushNotificationData>(
                        apns.notif.push_notification_data.clone(),
                    ) {
                        Ok(data) => data.notification_id,
                        Err(error) => {
                            return vec![Err(report!(error).context(DeliveryFailure::Other))];
                        }
                    }
                }
                NotificationChannel::Email(_) => {
                    return vec![Err(report!("access requests do not use email delivery")
                        .context(DeliveryFailure::Other))];
                }
            };
            match self
                .repository
                .notification_is_withdrawn(notification_id)
                .await
            {
                Ok(true) => return Vec::new(),
                Ok(false) => {}
                Err(error) => return vec![Err(error.context(DeliveryFailure::Other))],
            }
        }

        let results = match content {
            NotificationChannel::ConnGateway(ref conn) => Either::Left([self
                .deliver_conn_gateway(conn)
                .await
                .context(DeliveryFailure::Other)]),
            NotificationChannel::Email(_)
                if self.email_policy.types_off.contains(&message_type) =>
            {
                tracing::info!(
                    notification_type = message_type,
                    "dropping an email of a type this deployment does not send"
                );
                return Vec::new();
            }
            NotificationChannel::Email(email) => {
                match self.email_turned_off(&message_type, &email.to).await {
                    Ok(true) => {
                        tracing::info!(
                            notification_type = message_type,
                            "dropping an email its recipient turned off"
                        );
                        return Vec::new();
                    }
                    Ok(false) => Either::Left([self.deliver_email(&message_type, email).await]),
                    Err(error) => return vec![Err(error.context(DeliveryFailure::Other))],
                }
            }
            NotificationChannel::Ios(apns) => Either::Right(
                self.deliver_mobile(&apns)
                    .await
                    .into_iter()
                    .map(|r| r.context(DeliveryFailure::Mobile)),
            ),
        };

        results.into_iter().collect()
    }

    /// Deliver via connection gateway (WebSocket).
    async fn deliver_conn_gateway(
        &self,
        conn: &ConnGatewayNotification<'static, serde_json::Value>,
    ) -> Result<DeliverySuccess, Report> {
        self.realtime
            .send_notifications(&conn.recipients, &conn.notif)
            .await?;
        Ok(DeliverySuccess::ConnGateway)
    }

    /// Deliver mobile push (APNS and FCM) within one per-user fallback decision.
    ///
    /// Iterates per-user. If a user has a digest state machine entry, all
    /// endpoints are passed to [`BulkDigestEgressStateMachine::continue_machine`]
    /// in a single call. The state machine records SNS message IDs for successes
    /// and only queues a batch email if ALL endpoints fail.
    /// Users without a state machine entry are sent directly.
    async fn deliver_mobile(
        &self,
        apns: &APNSTargets<serde_json::Value>,
    ) -> Vec<Result<DeliverySuccess, Report>> {
        let total: usize = apns
            .ios_device_endpoints
            .values()
            .map(|u| u.endpoints.len() + u.android_endpoints.len())
            .sum();
        let mut out = Vec::with_capacity(total);

        for (user_id, user_apns) in &apns.ios_device_endpoints {
            let title = user_apns.title.as_deref();
            let ios = ios_notification(&apns.notif, user_id, title);
            let android = (!user_apns.android_endpoints.is_empty())
                .then(|| android_notification(apns, user_id.clone(), title));
            let checkers: Vec<_> = user_apns
                .endpoints
                .iter()
                .map(|endpoint| MobilePushSend {
                    mobile: &self.mobile,
                    endpoint_arn: endpoint,
                    notif: MobilePayload::Ios(&ios),
                    attributes: &apns.attributes,
                })
                .chain(android.iter().flat_map(|android| {
                    user_apns
                        .android_endpoints
                        .iter()
                        .map(move |endpoint| MobilePushSend {
                            mobile: &self.mobile,
                            endpoint_arn: endpoint,
                            notif: MobilePayload::Android(android),
                            attributes: &apns.attributes,
                        })
                }))
                .collect();
            let targets: Vec<_> = checkers
                .iter()
                .map(|checker| (checker.endpoint_arn, checker.notif))
                .collect();
            let results = if let Some(ref entry) = user_apns.digest_state {
                let req = ResumeMachineBRequest {
                    notification_enabled: entry.inner().clone(),
                    send_notifs: checkers,
                };
                let (results, batch_decision) = self.state_machine.continue_machine(req).await;
                if let Either::Right(Err(ref batch_err)) = batch_decision {
                    tracing::error!(error=?batch_err, "failed to queue digest batch after all pushes failed");
                }
                results
            } else {
                let mut results = Vec::with_capacity(checkers.len());
                for checker in checkers {
                    results.push(checker.send_notification().await);
                }
                results
            };
            for (result, (endpoint_arn, platform)) in results.into_iter().zip(targets) {
                if let Err(e) = &result
                    && e.downcast_current_context::<PushEndpointUnavailable>()
                        .is_some()
                {
                    self.remove_unavailable_endpoint(endpoint_arn).await;
                }
                out.push(result.map(|_| platform.success()));
            }
        }

        out
    }

    /// Remove the device registration for an endpoint SNS will no longer deliver to, so
    /// later notifications stop targeting it. The device gets a fresh registration the next
    /// time the app registers its push token.
    async fn remove_unavailable_endpoint(&self, endpoint_arn: &str) {
        tracing::info!(
            endpoint_arn,
            "removing device registration for unavailable push endpoint"
        );
        let _ = self
            .repository
            .delete_device_by_endpoint(endpoint_arn)
            .await
            .inspect_err(|e| {
                tracing::warn!(error=?e, endpoint_arn, "failed to remove device registration for unavailable push endpoint");
            });
    }

    /// Whether the recipient turned this email off. It is asked right before sending, because
    /// an email can wait in the queue for hours after it passed the checks at ingress.
    #[tracing::instrument(name = "notification_email.check_opt_out", skip_all, err)]
    async fn email_turned_off(
        &self,
        notification_type: &str,
        recipient: &RoxUserIdStr<'_>,
    ) -> Result<bool, Report> {
        let recipients = [recipient.copied()];
        let type_and_address = async {
            tokio::try_join!(
                self.repository
                    .get_users_with_type_disabled(notification_type, &recipients),
                async {
                    // Security notices reach the person whatever they unsubscribed from.
                    if notification_type == ACCOUNT_MANAGER_NOTICE_EVENT_TYPE {
                        return Ok(false);
                    }
                    self.repository
                        .is_email_unsubscribed(recipient.copied())
                        .await
                },
            )
        };
        let (type_disabled, unsubscribed) = tokio::time::timeout(OPT_OUT_TIMEOUT, type_and_address)
            .await
            .context("reading a recipient's email opt-outs exceeded timeout")??;
        Ok(unsubscribed || type_disabled.contains(recipient))
    }

    /// Deliver via email. An email that is not sent counts against no rate limit but the
    /// daily one, which counts tries.
    async fn deliver_email(
        &self,
        notification_type: &str,
        email: EmailNotification<'static>,
    ) -> Result<DeliverySuccess, Report<DeliveryFailure>> {
        let mut tickets = Vec::with_capacity(2);
        // The time limit is here, so that a send it cuts off still gives its tickets back.
        let sent = tokio::time::timeout(
            DELIVERY_TIMEOUT,
            self.send_within_limits(notification_type, email, &mut tickets),
        )
        .await
        .unwrap_or_else(|_| {
            tracing::warn!(notification_type, "Email delivery timed out");
            Err(report!(DeliveryFailure::Timeout))
        });
        if sent.is_err() {
            for ticket in tickets {
                let _ = self
                    .rate_limiter
                    .rollback_ticket(ticket)
                    .await
                    .inspect_err(|e| {
                        tracing::error!(error=?e, "Failed to rollback rate limit after email failure");
                    });
            }
        }
        sent.map(|()| DeliverySuccess::Email)
    }

    /// Send an email if its limits allow, leaving in `tickets` each one it was counted against.
    async fn send_within_limits(
        &self,
        notification_type: &str,
        email: EmailNotification<'static>,
        tickets: &mut Vec<RateLimitOk>,
    ) -> Result<(), Report<DeliveryFailure>> {
        let EmailNotification {
            content,
            to: recipient,
            rate_limit_config,
            rate_limit_key,
            sender_limit,
        } = email;

        // First, so that an email that only waits for tomorrow never holds a ticket another
        // email could be refused, and so deleted, for.
        let day = self.count_against_the_day(notification_type).await?;
        let limited = self
            .take_own_tickets(
                notification_type,
                sender_limit,
                (rate_limit_key, rate_limit_config),
                tickets,
            )
            .await;
        if let Err(error) = limited {
            // It was not tried.
            tickets.extend(day);
            return Err(error);
        }

        self.email
            .send_email(recipient, notification_type, &content)
            .await
            .inspect_err(|e| {
                // The recipient is an email address and the subject can carry the sender's
                // name, so only the type identifies the email.
                tracing::error!(error = ?e, notification_type, "Email delivery failed");
            })
            .context(DeliveryFailure::Other)
    }

    /// Count an email against its sender's limit and its own.
    async fn take_own_tickets(
        &self,
        notification_type: &str,
        sender_limit: Option<SenderLimit>,
        (key, config): (RateLimitKey, RateLimitConfig),
        tickets: &mut Vec<RateLimitOk>,
    ) -> Result<(), Report<DeliveryFailure>> {
        if let Some(SenderLimit { config, key }) = sender_limit {
            let ticket = self.take_ticket(key, config).await.inspect_err(|e| {
                if matches!(e.current_context(), DeliveryFailure::RateLimit(_)) {
                    tracing::warn!(
                        notification_type,
                        "dropping an email over its sender's limit"
                    );
                }
            })?;
            tickets.push(ticket);
        }
        tickets.push(self.take_ticket(key, config).await?);
        Ok(())
    }

    /// Count one try to send an email against the deployment's daily limit. There is no ticket
    /// for a security notice sent over it.
    async fn count_against_the_day(
        &self,
        notification_type: &str,
    ) -> Result<Option<RateLimitOk>, Report<DeliveryFailure>> {
        // Read once: the wait must end with the same day the email was counted against.
        let now = Utc::now();
        let config = RateLimitConfig {
            max_count: self.email_policy.per_day,
            // The key changes at midnight, so the counter only has to outlive its day.
            window: Duration::from_hours(48),
        };
        let counted = self
            .rate_limiter
            .check_rate_limit(daily_email_key(now), config)
            .await
            .context(DeliveryFailure::Other)?;
        match counted {
            Err(_) if notification_type != ACCOUNT_MANAGER_NOTICE_EVENT_TYPE => {
                Err(report!(DeliveryFailure::DailyEmailLimit {
                    retry_in: wait_for_next_day(now),
                }))
            }
            Err(_) => Ok(None),
            Ok(ticket) => Ok(Some(ticket)),
        }
    }

    /// Count one email against a rate limit.
    async fn take_ticket(
        &self,
        key: RateLimitKey,
        config: RateLimitConfig,
    ) -> Result<RateLimitOk, Report<DeliveryFailure>> {
        let result = self
            .rate_limiter
            .check_rate_limit(key, config)
            .await
            .context(DeliveryFailure::Other)?;
        result.map_err(|exceeded| {
            report!(
                "Rate limit key was exceeded. Current count is {} but max count is {}",
                exceeded.current_count,
                exceeded.max_count
            )
            .context(DeliveryFailure::RateLimit(exceeded))
        })
    }

    /// Delete an email that waited in the queue past [`EMAIL_MAX_AGE`]. Returns whether
    /// the message was such an email.
    async fn drop_stale_email(&self, message: &RawQueueMessage) -> Result<bool, Report> {
        let Some(age) = message.sent_at.map(|sent_at| Utc::now() - sent_at) else {
            return Ok(false);
        };
        if !message.body.is_email() || age <= EMAIL_MAX_AGE {
            return Ok(false);
        }
        tracing::warn!(
            notification_type = message.body.message_type(),
            age_hours = age.num_hours(),
            "dropping an email that waited too long to be sent"
        );
        self.queue.delete_message(&message.receipt_handle).await?;
        Ok(true)
    }
}

impl<Q, N, RT, M, E, R, S, D> NotificationEgress
    for NotificationEgressService<Q, N, RT, M, E, R, S, D>
where
    Q: NotificationQueue,
    N: NotificationRepository,
    RT: RealtimeSender,
    M: NotificationSender,
    E: EmailSender,
    R: RateLimitService,
    S: BulkDigestEgressStateMachine,
    D: DigestBatcher,
{
    #[tracing::instrument(ret, skip(self))]
    async fn poll_and_deliver(&self) -> Vec<Result<DeliverySuccess, Report>> {
        let messages = match self.queue.receive_messages().await {
            Ok(msgs) => msgs,
            Err(e) => {
                return vec![Err(e)];
            }
        };

        let mut results = Vec::new();

        let mut current = Vec::with_capacity(messages.len());
        for message in messages {
            match self.drop_stale_email(&message).await {
                Ok(true) => {}
                Ok(false) => current.push(message),
                // It stays queued and is dropped on a later poll, never sent.
                Err(e) => results.push(Err(e)),
            }
        }

        // Deliver all messages concurrently
        let delivery_futures: FuturesUnordered<_> = current
            .into_iter()
            .map(async |message| {
                let receipt_handle = message.receipt_handle;
                let email_tries = message
                    .body
                    .is_email()
                    .then_some((message.tries, message.sent_at));
                // An email has its own time limit inside; this one only bounds the cleanup.
                let time_limit = match email_tries {
                    Some(_) => DELIVERY_TIMEOUT * 2,
                    None => DELIVERY_TIMEOUT,
                };
                let delivery_results =
                    match tokio::time::timeout(time_limit, self.deliver_notification(message.body))
                        .await
                    {
                        Ok(x) => x,
                        Err(_) => {
                            tracing::warn!("Notification egress task timed out");
                            vec![Err(report!(DeliveryFailure::Timeout))]
                        }
                    };
                (receipt_handle, email_tries, delivery_results)
            })
            .collect();

        let outcomes: Vec<_> = delivery_futures.collect().await;

        for (receipt_handle, email_tries, delivery_results) in outcomes {
            let any_succeeded = delivery_results.iter().any(Result::is_ok);
            let all_mobile_failed = delivery_results.iter().all(
                |e| matches!(e, Err(e) if matches!(e.current_context(), DeliveryFailure::Mobile )),
            );
            let rate_limited = delivery_results.iter().any(|e| {
                matches!(
                    e.as_ref().map_err(Report::current_context),
                    Err(DeliveryFailure::RateLimit(_))
                )
            });

            let over_daily_limit = delivery_results.iter().find_map(|e| {
                match e.as_ref().map_err(Report::current_context) {
                    Err(DeliveryFailure::DailyEmailLimit { retry_in }) => Some(*retry_in),
                    _ => None,
                }
            });

            // Delete from the queue if any delivery succeeded, all failures were
            // mobile push failures, or delivery was rejected by the rate limit. Rate-limit
            // rejection is terminal; retrying the same notification would only
            // deliver stale notifications after the limit window expires.
            // A failed email waits longer each time until it is too old: the queue's own short
            // redelivery would use up the mail provider's quota.
            let settled = if any_succeeded || all_mobile_failed || rate_limited {
                self.queue.delete_message(&receipt_handle).await
            } else if let Some(delay) = over_daily_limit {
                // It was not tried, so it is never given up here; its age ends the wait.
                tracing::warn!(retry_in = ?delay, "daily email limit reached, email waits");
                self.queue.defer_message(&receipt_handle, delay).await
            } else if let Some((tries, sent_at)) = email_tries {
                match email_retry_delay(tries, sent_at.map(|sent_at| Utc::now() - sent_at)) {
                    Some(delay) => {
                        tracing::warn!(tries, retry_in = ?delay, "email not sent, trying again later");
                        self.queue.defer_message(&receipt_handle, delay).await
                    }
                    None => {
                        tracing::error!(tries, "giving up on an email that cannot be sent");
                        self.queue.delete_message(&receipt_handle).await
                    }
                }
            } else {
                Ok(())
            };
            if let Err(e) = settled {
                results.push(Err(e))
            }

            for result in delivery_results {
                results.push(result.map_err(Report::from));
            }
        }

        results
    }

    // #[tracing::instrument(err, skip(self))]
    async fn poll_email_digests<
        'a,
        T: NotificationExtEmail,
        F: Fn(DigestBatch) -> Result<T, Report> + Send + Sync + 'static,
    >(
        &'a self,
        f: &'a F,
    ) -> Result<ClaimResult<()>, Report> {
        let mut batch =
            match tokio::time::timeout(DELIVERY_TIMEOUT, self.digest_batcher.claim_ready_digest())
                .await
                .context("Dequeing redis batch exceeded timeout")??
            {
                ClaimResult::Ready(batch) => batch,
                v @ ClaimResult::Empty | v @ ClaimResult::Wait(_) => return Ok(v.map(|_| ())),
            };

        let recipient: RoxUserIdStr<'static> = batch.user_id.clone();
        let notification_ids: Vec<_> = batch
            .notifications
            .iter()
            .map(|notification| notification.notification_id)
            .collect();
        let eligible_notification_ids = self
            .repository
            .get_digest_eligible_notification_ids(recipient.copied(), &notification_ids)
            .await?;
        let original_count = batch.notifications.len();
        batch.notifications.retain(|notification| {
            eligible_notification_ids.contains(&notification.notification_id)
        });

        if batch.notifications.is_empty() {
            tracing::info!(
                user_id = %recipient,
                original_count,
                "Skipping email digest publish — all queued notifications are now read, deleted, or missing"
            );
            return Ok(ClaimResult::Ready(()));
        }

        let email_notif = f(batch)?;

        let typename = NotificationTypeName::new_from_notif(&email_notif);

        // Check if the user has disabled this notification type
        let type_disabled_users = self
            .repository
            .get_users_with_type_disabled(typename.as_ref(), &[recipient.copied()])
            .await?;

        if type_disabled_users.contains(&recipient) {
            tracing::info!(
                user_id = %recipient,
                notification_type = %typename.as_ref(),
                "Skipping email digest publish — user has disabled this notification type"
            );
            return Ok(ClaimResult::Ready(()));
        }

        let email_content = EmailCreateBundle::new(&email_notif).with_recipient(recipient);

        let message: QueueMessage<'static, T, ()> =
            QueueMessage::new_from_email(email_content, &typename);

        self.queue.publish(vec![message]).await?;

        Ok(ClaimResult::Ready(()))
    }
}
