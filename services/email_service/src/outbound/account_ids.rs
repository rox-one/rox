//! The accounts that sign in with addresses read from mail.

#[cfg(test)]
mod test;

use rox_user_id::user_id::RoxUserIdStr;
use std::collections::HashMap;

/// Account ids by lowercased sign-in address.
pub(crate) type AccountIds = HashMap<String, RoxUserIdStr<'static>>;

/// The accounts that sign in with `addresses`. An address nobody signs in
/// with is absent.
#[tracing::instrument(skip_all, fields(address_count = addresses.len()), err)]
pub(crate) async fn accounts_by_address(
    db: &sqlx::PgPool,
    addresses: &[String],
) -> Result<AccountIds, sqlx::Error> {
    if addresses.is_empty() {
        return Ok(AccountIds::new());
    }
    let addresses: Vec<String> = addresses.iter().map(|a| a.to_lowercase()).collect();
    let rows = sqlx::query!(
        r#"SELECT id, email FROM "User" WHERE email = ANY($1)"#,
        &addresses
    )
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|row| Some((row.email, RoxUserIdStr::try_from(row.id).ok()?)))
        .collect())
}

/// `id` was made from an address read from mail: the id of the account that
/// signs in with that address, else `id` itself.
pub(crate) async fn account_or(
    db: &sqlx::PgPool,
    id: RoxUserIdStr<'static>,
) -> Result<RoxUserIdStr<'static>, sqlx::Error> {
    let address = id.email_str().to_lowercase();
    let mut accounts = accounts_by_address(db, std::slice::from_ref(&address)).await?;
    Ok(accounts.remove(&address).unwrap_or(id))
}
