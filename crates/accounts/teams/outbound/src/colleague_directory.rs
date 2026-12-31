//! [`ColleagueDirectory`] adapter backed by the contacts directory.

use contacts_core::ports::CorrespondentsService;
use rootcause::Report;
use rox_user_id::{email::Email, lowercased::Lowercase, user_id::RoxUserIdStr};
use sqlx::PgPool;

use teams_core::domain_notice::ColleagueDirectory;

use crate::account_email::account_email;

/// Reads a user's email correspondents from the contacts crate.
pub struct ContactsColleagueDirectory<S> {
    contacts: S,
    pool: PgPool,
}

impl<S> ContactsColleagueDirectory<S> {
    /// Creates the directory over the contacts service and the accounts' database.
    pub fn new(contacts: S, pool: PgPool) -> Self {
        Self { contacts, pool }
    }
}

impl<S: CorrespondentsService> ColleagueDirectory for ContactsColleagueDirectory<S> {
    async fn contacts(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> Result<Vec<RoxUserIdStr<'static>>, Report> {
        self.contacts.correspondents(user_id.clone()).await
    }

    async fn account_email(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> Result<Email<Lowercase<'static>>, Report> {
        account_email(&self.pool, user_id)
            .await
            .map_err(|error| rootcause::report!("{error:#}"))
    }
}
