//! Reads people's Rox addresses.

use std::collections::HashMap;

use sqlx::PgPool;

use crate::domain::shown_emails::{PersonAddresses, RoxAddress};

#[cfg(test)]
mod test;

/// [`PersonAddresses`] over the `person_rox_addresses` view.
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
    ) -> Result<HashMap<String, RoxAddress>, sqlx::Error> {
        let rows = sqlx::query_as::<_, (String, String, bool)>(
            "SELECT user_profile_id, address, takes_mail FROM person_rox_addresses
             WHERE user_profile_id = ANY($1)",
        )
        .bind(people)
        .fetch_all(&self.0)
        .await?;
        Ok(rows
            .into_iter()
            .map(|(id, address, takes_mail)| {
                (
                    id,
                    RoxAddress {
                        address,
                        takes_mail,
                    },
                )
            })
            .collect())
    }
}
