//! An account's id and the address it signs in with, each found from the other.
//! An id is not read as an address: it only holds one by history.

#[cfg(test)]
mod test;

use sqlx::{Pool, Postgres};

/// The address `user_id` signs in with, lowercased.
///
/// Someone without an account, such as a person invited by address, has no row
/// to read: the id made for them is their address.
#[tracing::instrument(skip_all, err)]
pub async fn sign_in_address(db: &Pool<Postgres>, user_id: &str) -> Result<String, sqlx::Error> {
    let stored = sqlx::query_scalar!(r#"SELECT email FROM "User" WHERE id = $1"#, user_id)
        .fetch_optional(db)
        .await?;
    Ok(match stored {
        Some(address) => address.to_lowercase(),
        None => user_id
            .split_once('|')
            .map_or(user_id, |(_, address)| address)
            .to_lowercase(),
    })
}

/// The id of the account that signs in with `address`, if there is one.
#[tracing::instrument(skip_all, err)]
pub async fn user_id_by_address(
    db: &Pool<Postgres>,
    address: &str,
) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar!(
        r#"SELECT id FROM "User" WHERE email = $1"#,
        address.to_lowercase(),
    )
    .fetch_optional(db)
    .await
}
