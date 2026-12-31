//! Implementation of [UserExistenceChecker] that queries the database.

use notification_core::models::email_notification_digest::ports::UserExistenceChecker;
use rootcause::Report;
use rox_user_id::user_id::RoxUserIdStr;
use sqlx::PgPool;

/// Database-backed implementation of [UserExistenceChecker].
///
/// Checks if a user exists by querying the User table.
pub struct DbUserExistenceChecker {
    db: PgPool,
}

impl DbUserExistenceChecker {
    /// Create a new [DbUserExistenceChecker] with the given database pool.
    pub fn new(db: PgPool) -> Self {
        Self { db }
    }
}

impl UserExistenceChecker for DbUserExistenceChecker {
    async fn user_exists<'a>(&self, id: RoxUserIdStr<'a>) -> Result<bool, Report> {
        let result = sqlx::query!(
            r#"
            SELECT id
            FROM "User"
            WHERE id = $1 OR email = $2
            LIMIT 1
            "#,
            id.as_ref(),
            // Someone invited by address may have signed up since.
            id.email_str(),
        )
        .fetch_optional(&self.db)
        .await?;

        Ok(result.is_some())
    }
}
