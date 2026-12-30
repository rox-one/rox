//! PostgreSQL storage for users' account-wide notification opt-outs.

use notification_core::opt_out::OptOutRepository;
use rootcause::Report;
use rox_user_id::user_id::RoxUserIdStr;
use sqlx::PgPool;

/// Adapter for the `user_mute_notification` and
/// `notification_email_unsubscribe` tables.
#[derive(Clone)]
pub struct PgOptOutRepository(pub PgPool);

impl OptOutRepository for PgOptOutRepository {
    async fn mute_all(&self, user: RoxUserIdStr<'_>) -> Result<(), Report> {
        sqlx::query!(
            r#"
        INSERT INTO user_mute_notification (user_id) VALUES ($1)
        ON CONFLICT (user_id) DO NOTHING
        "#,
            user.as_ref()
        )
        .execute(&self.0)
        .await?;

        Ok(())
    }

    async fn unmute_all(&self, user: RoxUserIdStr<'_>) -> Result<(), Report> {
        sqlx::query!(
            r#"
        DELETE FROM user_mute_notification WHERE user_id = $1
        "#,
            user.as_ref()
        )
        .execute(&self.0)
        .await?;

        Ok(())
    }

    async fn unsubscribe_email(&self, user: RoxUserIdStr<'_>) -> Result<(), Report> {
        sqlx::query!(
            r#"
        INSERT INTO notification_email_unsubscribe (email)
        VALUES (LOWER(COALESCE((SELECT email FROM "User" WHERE id = $1), $2)))
        ON CONFLICT (email) DO NOTHING
        "#,
            user.as_ref(),
            // Without an account, the address is the one in the id.
            user.email_str(),
        )
        .execute(&self.0)
        .await?;

        Ok(())
    }
}

#[cfg(test)]
mod test;
