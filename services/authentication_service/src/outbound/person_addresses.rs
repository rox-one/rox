//! Reads people's Rox addresses.

use std::collections::HashMap;

use sqlx::PgPool;

use crate::domain::shown_emails::{PersonAddresses, RoxAddress};

#[cfg(test)]
mod test;

/// [`PersonAddresses`] over account links and the `person_rox_addresses` view.
pub struct PgPersonAddresses(PgPool);

impl PgPersonAddresses {
    /// Reads from `db`.
    pub fn new(db: PgPool) -> Self {
        Self(db)
    }
}

impl PersonAddresses for PgPersonAddresses {
    type Err = sqlx::Error;

    async fn rox_addresses(
        &self,
        people: &[String],
    ) -> Result<HashMap<String, Option<RoxAddress>>, sqlx::Error> {
        let rows = sqlx::query_as::<_, (String, Option<String>, Option<bool>)>(
            // The link outlives the person's `User` row, so a deleted account is
            // still told from an address nobody signed up with.
            "SELECT link.user_profile_id, own.address, own.takes_mail
             FROM account_user_links link
             LEFT JOIN person_rox_addresses own ON own.user_profile_id = link.user_profile_id
             WHERE link.user_profile_id = ANY($1)",
        )
        .bind(people)
        .fetch_all(&self.0)
        .await?;
        Ok(rows
            .into_iter()
            .map(|(id, address, takes_mail)| {
                let own = address.map(|address| RoxAddress {
                    address,
                    takes_mail: takes_mail.unwrap_or(false),
                });
                (id, own)
            })
            .collect())
    }

    async fn sign_in_address(&self, id: &str) -> Result<Option<String>, sqlx::Error> {
        sqlx::query_scalar!(r#"SELECT email FROM "User" WHERE id = $1"#, id)
            .fetch_optional(&self.0)
            .await
    }
}
