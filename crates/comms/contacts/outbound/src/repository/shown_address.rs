use rootcause::Report;
use rox_user_id::{handle::MailboxHandle, user_id::RoxUserIdStr};
use sqlx::PgPool;

#[cfg(test)]
mod test;

/// The person shown by the Rox address of `handle` instead of the one they
/// sign in with, whoever asks: the caller keeps only people its viewer knows.
#[tracing::instrument(
    name = "contacts.shown_address.read",
    skip_all,
    fields(found = tracing::field::Empty),
    err
)]
pub(super) async fn person_shown_by(
    db: &PgPool,
    handle: &MailboxHandle,
) -> Result<Option<RoxUserIdStr<'static>>, Report> {
    // The handle's primary key finds the account; the view decides whether the
    // person chose to be shown by it.
    let person: Option<String> = sqlx::query_scalar(
        "SELECT shown.user_profile_id
         FROM handles h
         JOIN person_shown_addresses shown ON shown.account_id = h.account_id
         JOIN account_user_links l ON l.user_profile_id = shown.user_profile_id
         WHERE h.normalized = $1 AND shown.address = $2
         ORDER BY l.is_primary DESC, shown.user_profile_id
         LIMIT 1",
    )
    .bind(handle.as_str())
    .bind(handle.email_address())
    .fetch_optional(db)
    .await?;
    tracing::Span::current().record("found", person.is_some());
    // A legacy id that is not a valid user id is never a result.
    Ok(person.and_then(|id| RoxUserIdStr::try_from(id).ok()))
}
