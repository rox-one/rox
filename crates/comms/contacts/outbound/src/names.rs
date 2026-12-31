use contacts_core::{
    models::{contact::ContactName, page::MAX_CONTACT_PAGE_SIZE},
    ports::ContactNameReader,
};
use non_empty::NonEmpty;
use rootcause::{Report, prelude::*};
use rox_user_id::{cowlike::CowLike, user_id::RoxUserIdStr};
use sqlx::PgPool;
use std::{collections::HashMap, ops::Deref};

/// Reuses the user-name owner's existing profile/address-book precedence query.
pub struct DbContactNames {
    db: PgPool,
}

impl DbContactNames {
    /// Use the same database source as directory membership reads.
    pub fn new(db: PgPool) -> Self {
        Self { db }
    }
}

impl DbContactNames {
    /// The addresses of the accounts among `ids`, by id. An id built from an
    /// address before its account was given another one has no row here.
    async fn addresses(&self, ids: &[&str]) -> Result<HashMap<String, String>, Report> {
        Ok(sqlx::query!(
            r#"SELECT id, lower(email) AS "address!" FROM "User" WHERE id = ANY($1::text[])"#,
            ids as &[&str],
        )
        .fetch_all(&self.db)
        .await?
        .into_iter()
        .map(|row| (row.id, row.address))
        .collect())
    }

    /// Names a nameless person after their Rox handle, so they are found and
    /// listed by it: without a name a reader falls back to the address they
    /// sign in with.
    async fn name_by_shown_handle(&self, names: &mut [ContactName]) -> Result<(), Report> {
        let nameless: Vec<String> = names
            .iter()
            .filter(|name| name.display_name().is_none())
            .map(|name| name.user_id.to_string())
            .collect();
        if nameless.is_empty() {
            return Ok(());
        }
        let mut handles: HashMap<String, String> = sqlx::query_as::<_, (String, String)>(
            "SELECT user_profile_id, split_part(address, '@', 1)
             FROM person_rox_addresses WHERE user_profile_id = ANY($1)",
        )
        .bind(&nameless)
        .fetch_all(&self.db)
        .await?
        .into_iter()
        .collect();
        for name in names {
            if let Some(handle) = handles.remove(name.user_id.as_ref()) {
                name.first_name = Some(handle);
                name.last_name = None;
            }
        }
        Ok(())
    }
}

impl ContactNameReader for DbContactNames {
    #[tracing::instrument(name = "contacts.names.read", skip_all, fields(contact_count = contacts.len() as i64), err)]
    async fn contact_names(
        &self,
        viewer: RoxUserIdStr<'_>,
        contacts: &[RoxUserIdStr<'static>],
    ) -> Result<Vec<ContactName>, Report> {
        if contacts.len() > usize::from(MAX_CONTACT_PAGE_SIZE) {
            return Err(rootcause::report!("contact name batch exceeded its bound"));
        }
        let Ok(ids) = NonEmpty::new(
            contacts
                .iter()
                .map(|id| id.deref().copied())
                .collect::<Vec<_>>(),
        ) else {
            return Ok(Vec::new());
        };
        let id_strings: Vec<&str> = contacts.iter().map(|id| id.as_ref()).collect();
        let mut addresses = self.addresses(&id_strings).await?;
        let names = rox_db_client::user::get_user_name::get_user_names_with_email(
            &self.db,
            viewer.as_ref(),
            ids,
        )
        .await
        .into_rootcause()?;
        let mut names: Vec<ContactName> = names
            .into_iter()
            .filter_map(|name| {
                let address = addresses.remove(&name.id);
                let unknown = ContactName::unknown(RoxUserIdStr::try_from(name.id).ok()?);
                Some(ContactName {
                    address: address.unwrap_or_else(|| unknown.address.clone()),
                    first_name: name.first_name,
                    last_name: name.last_name,
                    ..unknown
                })
            })
            .collect();
        self.name_by_shown_handle(&mut names).await?;
        Ok(names)
    }
}

#[cfg(test)]
mod test;
