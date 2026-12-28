//! Daily limits on mail from `@rox.one` mailboxes to the outside.
//!
//! All of them share one domain and one sending account with the sign-in codes:
//! a single mailbox sending spam would get everybody's mail refused.

use email_api_client_core::models::EmailApiError;
use rox_user_id::handle::MailboxHandle;
use sqlx::PgPool;
use uuid::Uuid;

#[cfg(test)]
mod test;

/// Outside recipients one mailbox may write to in 24 hours.
const DAILY_RECIPIENTS: i64 = 100;
/// The same for an account younger than [`NEW_ACCOUNT_DAYS`].
const NEW_ACCOUNT_DAILY_RECIPIENTS: i64 = 20;
const NEW_ACCOUNT_DAYS: i32 = 7;
/// Outside recipients of all mailboxes together in 24 hours. It leaves the rest
/// of the sending plan, 50,000 letters a month, to sign-in codes.
const DAILY_RECIPIENTS_OF_ALL: i64 = 1000;
/// Resend takes no more addresses in one letter.
const RECIPIENTS_PER_MESSAGE: usize = 50;

/// Why a letter to the outside is not sent.
#[derive(Debug, thiserror::Error)]
pub enum SendLimitError {
    /// Too many addresses in one letter.
    #[error("a message can have at most {RECIPIENTS_PER_MESSAGE} recipients outside Rox")]
    TooManyRecipients,
    /// The mailbox used up its day.
    #[error("the mailbox reached its daily limit of recipients outside Rox")]
    MailboxLimit,
    /// All mailboxes together used up the day.
    #[error("mail to recipients outside Rox reached its daily limit")]
    ServiceLimit,
    /// The counts could not be read or written.
    #[error("outbound mail limits are unavailable")]
    Storage(#[from] sqlx::Error),
}

impl From<SendLimitError> for EmailApiError {
    fn from(error: SendLimitError) -> Self {
        let message = error.to_string();
        match error {
            SendLimitError::Storage(_) => Self::Transient { message },
            _ => Self::Permanent { message },
        }
    }
}

/// Counts `recipients` outside addresses of a message against the limits, or
/// refuses it. Submitting the same message again counts nothing new.
#[tracing::instrument(skip(pool, sender), err)]
pub async fn count_outside_recipients(
    pool: &PgPool,
    message_id: Uuid,
    sender: &MailboxHandle,
    recipients: usize,
) -> Result<(), SendLimitError> {
    let recipients = i32::try_from(recipients)
        .ok()
        .filter(|count| usize::try_from(*count).is_ok_and(|count| count <= RECIPIENTS_PER_MESSAGE))
        .ok_or(SendLimitError::TooManyRecipients)?;

    let mut tx = pool.begin().await?;
    // Sends count themselves one after another, so two at once can't both take
    // the last place.
    sqlx::query!("SELECT pg_advisory_xact_lock(hashtextextended('rox-outbound-sends', 0))")
        .fetch_one(&mut *tx)
        .await?;
    sqlx::query!("DELETE FROM rox_outbound_sends WHERE created_at < now() - INTERVAL '2 days'")
        .execute(&mut *tx)
        .await?;

    let counted = sqlx::query_scalar!(
        "SELECT recipients FROM rox_outbound_sends WHERE message_id = $1",
        message_id,
    )
    .fetch_optional(&mut *tx)
    .await?
    .unwrap_or(0);
    let added = i64::from(recipients - counted);
    if added <= 0 {
        return Ok(());
    }

    let used = sqlx::query!(
        r#"
        SELECT
            COALESCE(sum(recipients) FILTER (WHERE sender_handle = $1), 0) AS "mailbox!",
            COALESCE(sum(recipients), 0) AS "all!",
            COALESCE((
                SELECT a.created_at > now() - make_interval(days => $2)
                FROM rox_mailboxes m
                JOIN accounts a ON a.id = m.account_id
                WHERE m.handle = $1
            ), true) AS "is_new!"
        FROM rox_outbound_sends
        WHERE created_at > now() - INTERVAL '24 hours'
        "#,
        sender.as_str(),
        NEW_ACCOUNT_DAYS,
    )
    .fetch_one(&mut *tx)
    .await?;

    let mailbox_limit = if used.is_new {
        NEW_ACCOUNT_DAILY_RECIPIENTS
    } else {
        DAILY_RECIPIENTS
    };
    if used.mailbox + added > mailbox_limit {
        return Err(SendLimitError::MailboxLimit);
    }
    if used.all + added > DAILY_RECIPIENTS_OF_ALL {
        tracing::error!(
            used = used.all,
            "all @rox.one mailboxes together reached the daily limit"
        );
        return Err(SendLimitError::ServiceLimit);
    }

    sqlx::query!(
        r#"
        INSERT INTO rox_outbound_sends (message_id, sender_handle, recipients)
        VALUES ($1, $2, $3)
        ON CONFLICT (message_id) DO UPDATE SET recipients = EXCLUDED.recipients, created_at = now()
        "#,
        message_id,
        sender.as_str(),
        recipients,
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}
