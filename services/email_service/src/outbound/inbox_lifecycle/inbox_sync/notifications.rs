use super::*;
use crate::outbound::account_ids::account_or;
use entity_kind::EntityType;
use model_notifications::NewEmailMetadata;
use notification_core::service::NotificationIngress;
use {
    notification_core::models::SendNotificationRequest,
    notification_core::models::SendNotificationRequestBuilder,
};

impl InboxSyncNotifications for InboxSyncEffects {
    fn notify(&self, mut value: InboxSyncNotification) -> BoxFuture<'_, ()> {
        Box::pin(async move {
            if let Some(id) = value.sender_id.take() {
                // The lookup logs its failure; the notification then goes out
                // with the id made from the sender's address.
                value.sender_id = Some(account_or(&self.db, id.clone()).await.unwrap_or(id));
            }
            let apns = value.apns;
            let request = notification_request(value);
            if apns {
                publish_new_email_notification(self, request.with_apns()).await;
            } else {
                publish_new_email_notification(self, request).await;
            }
        })
    }
}
async fn publish_new_email_notification<U: serde::Serialize + Send + Sync + 'static>(
    ctx: &InboxSyncEffects,
    request: SendNotificationRequest<'_, NewEmailMetadata, U>,
) {
    if let Err(e) = ctx
        .notification_ingress_service
        .send_notification(request)
        .await
    {
        tracing::error!(error=?e, "unable to send notification");
    }
}

fn notification_request(
    value: InboxSyncNotification,
) -> SendNotificationRequest<'static, NewEmailMetadata, ()> {
    let notification = NewEmailMetadata {
        sender: value.sender,
        to_email: value.to_email,
        thread_id: value.thread_id.to_string(),
        subject: value.subject,
        snippet: value.snippet,
    };
    let builder = SendNotificationRequestBuilder {
        notification_entity: EntityType::EmailThread
            .with_entity_string(value.thread_id.to_string()),
        secondary_notification_entity: None,
        notification,
        sender_id: value.sender_id,
        recipient_ids: value.recipients,
    };
    let mut request = builder.into_request();
    if value.realtime {
        request = request.with_conn_gateway();
    }
    request
}

#[cfg(test)]
mod test;
