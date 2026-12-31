//! The address an account signs in with, read from the account row.

#[cfg(test)]
mod test;

use rox_user_id::{cowlike::CowLike, email::Email, lowercased::Lowercase, user_id::RoxUserIdStr};
use sqlx::PgExecutor;

/// The sign-in address of `user_id`, lowercased.
///
/// Someone without an account, such as a person invited by address, has no
/// row to read: the id made for them is their address.
pub(crate) async fn account_email(
    executor: impl PgExecutor<'_>,
    user_id: &RoxUserIdStr<'_>,
) -> anyhow::Result<Email<Lowercase<'static>>> {
    let stored = sqlx::query_scalar!(
        r#"SELECT email FROM "User" WHERE id = $1"#,
        user_id.as_ref(),
    )
    .fetch_optional(executor)
    .await?;
    let Some(stored) = stored else {
        return Ok(user_id.email_part().lowercase().into_owned());
    };
    // The address itself stays out of the error, which callers log.
    Email::parse_from_str(&stored)
        .map(|email| email.into_owned().lowercase())
        .map_err(|_| anyhow::anyhow!("the account's stored email is not an address"))
}
