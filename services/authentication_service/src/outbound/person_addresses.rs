//! Reads the addresses people chose to be shown by.

use std::collections::HashMap;

use sqlx::PgPool;

use crate::domain::shown_emails::PersonAddresses;

#[cfg(test)]
mod test;

/// [`PersonAddresses`] over the `person_shown_addresses` view.
pub struct PgPersonAddresses(PgPool);

impl PgPersonAddresses {
    /// Reads from `db`.
    pub fn new(db: PgPool) -> Self {
        Self(db)
    }
}

impl PersonAddresses for PgPersonAddresses {
    type Err = sqlx::Error;

    async fn chosen_addresses(
        &self,
        people: &[String],
    ) -> Result<HashMap<String, String>, sqlx::Error> {
        let rows = sqlx::query_as::<_, (String, String)>(
            "SELECT user_profile_id, address FROM person_shown_addresses
             WHERE user_profile_id = ANY($1)",
        )
        .bind(people)
        .fetch_all(&self.0)
        .await?;
        Ok(rows.into_iter().collect())
    }
}
