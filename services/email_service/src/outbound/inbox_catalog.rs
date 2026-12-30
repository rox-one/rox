use email_links_core::ports::InboxDirectory;
use email_types::service::backfill::BackfillJobStatus;
use rox_user_id::user_id::RoxUserIdStr;
use std::collections::HashSet;
use uuid::Uuid;
use {
    email_core::mailbox::MailboxError, email_core::mailbox::catalog::*,
    email_core::models::EmailBackfillStatus,
};

pub struct PgInboxCatalog(pub sqlx::PgPool);
impl InboxCatalogRepository for PgInboxCatalog {
    async fn accessible_details(
        &self,
        actor: &RoxUserIdStr<'_>,
    ) -> Result<Vec<InboxCatalogFacts>, MailboxError> {
        let inboxes = email_links_outbound::PgEmailLinks::new(self.0.clone())
            .inbox_details(actor)
            .await
            .map_err(|_| MailboxError::Persistence)?;
        let imap_ids: Vec<_> = inboxes
            .iter()
            .filter(|inbox| inbox.link.provider == email_types::service::link::UserProvider::Imap)
            .map(|inbox| inbox.link.id)
            .collect();
        let yandex = yandex_oauth_links(&self.0, actor, &imap_ids).await?;
        Ok(inboxes
            .into_iter()
            .map(|inbox| InboxCatalogFacts {
                uses_yandex_oauth: yandex.contains(&inbox.link.id),
                link: inbox.link,
                mailbox_issue: inbox.mailbox_issue,
                unreadable_messages: inbox.unreadable_messages,
                settings: inbox.settings,
                latest_backfill_status: inbox.latest_backfill_status.map(|status| match status {
                    BackfillJobStatus::Init => EmailBackfillStatus::Init,
                    BackfillJobStatus::InProgress => EmailBackfillStatus::InProgress,
                    BackfillJobStatus::Complete => EmailBackfillStatus::Complete,
                    BackfillJobStatus::Cancelled => EmailBackfillStatus::Cancelled,
                    BackfillJobStatus::Failed => EmailBackfillStatus::Failed,
                }),
                photo_url: inbox.photo_url,
                granted_scopes: inbox.provider_granted_scopes,
                calendar_disabled: inbox.calendar_disabled,
                has_calendar_data: inbox.has_calendar_data,
                mailbox_unavailable: inbox.mailbox_unavailable,
                removing: inbox.removing,
                promoted_shared: inbox.promoted_shared,
                delegated_to_others: inbox.delegated_to_others,
            })
            .collect())
    }
}

/// Identify current provider authentication mode, not the address domain or
/// a historical OAuth grant. The list has already filtered access; independently
/// repeat access checks for this batch so a removed delegation is not consulted.
async fn yandex_oauth_links(
    db: &sqlx::PgPool,
    actor: &RoxUserIdStr<'_>,
    links: &[Uuid],
) -> Result<HashSet<Uuid>, MailboxError> {
    if links.is_empty() {
        return Ok(HashSet::new());
    }
    let ids = sqlx::query_scalar::<_,Uuid>(r#"
        SELECT l.id FROM email_links l
        JOIN yandex_mail_oauth_grants g ON g.link_id=l.id
            AND g.grant_generation=l.grant_generation AND g.owner_user_id=l.rox_id
            AND g.owner_uuid::text=l.fusionauth_user_id
        JOIN "User" u ON u.id=g.owner_user_id AND u.rox_user_id=g.owner_uuid
        WHERE l.id=ANY($1) AND l.provider='IMAP' AND g.status IN('active','reauth_required')
            AND l.disconnect_requested_at IS NULL AND l.deleting_at IS NULL
            AND (l.rox_id=$2 OR EXISTS(SELECT 1 FROM rox_user_links a WHERE a.link_id=l.id AND a.primary_rox_id=$2 AND a.child_rox_id=l.rox_id))
    "#).bind(links).bind(actor.as_ref()).fetch_all(db).await.map_err(|_|MailboxError::Persistence)?;
    Ok(ids.into_iter().collect())
}
#[cfg(test)]
mod test;
