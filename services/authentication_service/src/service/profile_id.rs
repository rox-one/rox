//! The id of the profile that signs in with an address.

#[cfg(test)]
mod test;

/// The id of the profile that signs in with `email`. An address without a
/// profile yet gets the id made from it, the one such a person is known by.
pub async fn profile_id_for_email(
    db: impl sqlx::PgExecutor<'_>,
    email: &str,
) -> Result<String, sqlx::Error> {
    let address = email.trim().to_lowercase();
    let stored = sqlx::query_scalar!(r#"SELECT id FROM "User" WHERE email = $1"#, address)
        .fetch_optional(db)
        .await?;
    Ok(stored.unwrap_or_else(|| format!("macro|{address}")))
}
