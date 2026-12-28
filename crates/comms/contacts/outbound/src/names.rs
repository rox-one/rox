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
    /// Names a nameless person who is shown by their Rox address after its
    /// handle, so they are found and listed by it: without a name a reader
    /// falls back to the address they sign in with.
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
             FROM person_shown_addresses WHERE user_profile_id = ANY($1)",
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
                Some(ContactName {
                    user_id: RoxUserIdStr::try_from(name.id).ok()?,
                    first_name: name.first_name,
                    last_name: name.last_name,
                })
            })
            .collect();
        self.name_by_shown_handle(&mut names).await?;
        Ok(names)
    }
}

#[cfg(test)]
mod test;
