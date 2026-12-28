//! Unfinished sign-in and mailbox link attempts older than a day. The rows are
//! small and few, so one statement per table clears them all: the run's limit
//! does not apply.

#[cfg(test)]
mod test;

use rootcause::{Report, prelude::IntoRootcause as _};
use sqlx::PgPool;

use crate::domain::{Bounds, Due, Erased, LINK_ATTEMPT_RETENTION};

/// The attempts that may be erased now. An attempt whose identity link the
/// authentication service still has to release is held.
pub async fn due(pool: &PgPool, bounds: &Bounds) -> Result<Due, Report> {
    let row = sqlx::query!(
        r#"SELECT
               (SELECT count(*) FROM in_progress_user_link
                WHERE created_at < $1 AND NOT identity_link_created)
             + (SELECT count(*) FROM in_progress_email_link WHERE created_at < $1) AS "due!",
               (SELECT count(*) FROM in_progress_user_link
                WHERE created_at < $1 AND identity_link_created) AS "held!""#,
        (bounds.now - LINK_ATTEMPT_RETENTION).naive_utc()
    )
    .fetch_one(pool)
    .await?;
    Ok(Due {
        count: row.due.unsigned_abs(),
        held: row.held.unsigned_abs(),
        oldest: Vec::new(),
    })
}

/// Erase them with the policy `user_link_cleanup_service` runs.
#[tracing::instrument(name = "data_cleanup.link_attempts", skip_all, err)]
pub async fn erase(pool: &PgPool, bounds: &Bounds) -> Result<Erased, Report> {
    let before = due(pool, bounds).await?.count;
    rox_db_client::in_progress_user_link::delete_day_old_in_progress_user_links(pool)
        .await
        .into_rootcause()?;
    rox_db_client::in_progress_email_link::delete_day_old_in_progress_email_links(pool)
        .await
        .into_rootcause()?;
    Ok(Erased {
        erased: before.saturating_sub(due(pool, bounds).await?.count),
        ..Erased::default()
    })
}
