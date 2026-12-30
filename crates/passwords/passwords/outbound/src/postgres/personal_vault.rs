//! Which vault scope is an account's personal one.
use super::*;

#[cfg(test)]
mod test;

/// The stored personal vault of `user`, or the one derived from its id. A
/// derived scope stored for another account is that account's: `None`.
pub(super) async fn personal_vault(
    executor: impl sqlx::PgExecutor<'_>,
    user: &rox_user_id::user_id::RoxUserIdStr<'_>,
) -> Result<Option<TeamId>, Error> {
    let derived = personal_vault_id(user.as_ref());
    let rows = sqlx::query!(
        "SELECT user_id, vault_id FROM personal_password_vaults WHERE user_id = $1 OR vault_id = $2",
        user.as_ref(),
        derived.0,
    )
    .fetch_all(executor)
    .await
    .map_err(database_error)?;
    if let Some(own) = rows.iter().find(|row| row.user_id == user.as_ref()) {
        return Ok(Some(TeamId(own.vault_id)));
    }
    Ok(rows.is_empty().then_some(derived))
}
