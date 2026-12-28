use super::{DbContactsRepository, shown_address::person_shown_by};
use contacts_core::{
    models::{
        contact::{Contact, ContactId, ContactName},
        people::{NamedPeopleQuery, PeopleSearchLimit, PersonMatch},
    },
    ports::PeopleSearchRepository,
};
use rootcause::Report;
use rox_user_id::user_id::RoxUserIdStr;

impl PeopleSearchRepository for DbContactsRepository {
    #[tracing::instrument(
        name = "contacts.people_search.read",
        skip_all,
        fields(limit = i64::from(limit.get()), result_count = tracing::field::Empty),
        err
    )]
    async fn search_people(
        &self,
        viewer: RoxUserIdStr<'_>,
        needle: &str,
        limit: PeopleSearchLimit,
    ) -> Result<Vec<PersonMatch>, Report> {
        // The read's cost follows the viewer's contact count, so bound it.
        let mut transaction = self.db.begin().await?;
        sqlx::query!("SET LOCAL statement_timeout = '5s'")
            .execute(&mut *transaction)
            .await?;
        let rows = sqlx::query_file!(
            "src/repository/people_search.sql",
            viewer.as_ref(),
            needle,
            i64::from(limit.get()),
        )
        .fetch_all(&mut *transaction)
        .await?;
        transaction.commit().await?;
        tracing::Span::current().record("result_count", rows.len() as i64);
        Ok(rows
            .into_iter()
            .filter_map(|row| {
                // Legacy IDs that are not valid user IDs are never results.
                let user_id = RoxUserIdStr::try_from(row.user_id).ok()?;
                let name = ContactName {
                    user_id: user_id.clone(),
                    first_name: row.first_name,
                    last_name: row.last_name,
                }
                .display_name();
                Some(PersonMatch {
                    contact: Contact {
                        id: ContactId::for_viewer(&viewer, &user_id),
                        user_id,
                        name,
                        // Ranked search does not read the list-aware directory yet.
                        lists: Vec::new(),
                    },
                    is_teammate: row.is_teammate,
                    is_agent: row.is_agent,
                })
            })
            .collect())
    }

    #[tracing::instrument(
        name = "contacts.people_named.read",
        skip_all,
        fields(limit = i64::from(limit.get()), result_count = tracing::field::Empty),
        err
    )]
    async fn name_people(
        &self,
        viewer: RoxUserIdStr<'_>,
        query: &NamedPeopleQuery,
        limit: PeopleSearchLimit,
    ) -> Result<Vec<PersonMatch>, Report> {
        if let Some(handle) = query.rox_handle() {
            let Some(person) = person_shown_by(&self.db, &handle).await? else {
                return Ok(Vec::new());
            };
            // The ranked search reads the viewer's directory only, so someone
            // outside it stays unknown to the viewer. Others' addresses may
            // hold this one, so the match is picked from a full result.
            let mut found = self
                .search_people(viewer, person.email_str(), PeopleSearchLimit::MAX)
                .await?;
            found.retain(|found| found.contact.user_id == person);
            tracing::Span::current().record("result_count", found.len() as i64);
            return Ok(found);
        }
        // The read's cost follows the viewer's contact count, so bound it.
        let mut transaction = self.db.begin().await?;
        sqlx::query!("SET LOCAL statement_timeout = '5s'")
            .execute(&mut *transaction)
            .await?;
        let rows = sqlx::query_file!(
            "src/repository/people_named.sql",
            viewer.as_ref(),
            query.text(),
            i64::from(limit.get()),
        )
        .fetch_all(&mut *transaction)
        .await?;
        transaction.commit().await?;
        tracing::Span::current().record("result_count", rows.len() as i64);
        Ok(rows
            .into_iter()
            .filter_map(|row| {
                // Legacy IDs that are not valid user IDs are never results.
                let user_id = RoxUserIdStr::try_from(row.user_id).ok()?;
                let name = ContactName {
                    user_id: user_id.clone(),
                    first_name: row.first_name,
                    last_name: row.last_name,
                }
                .display_name();
                Some(PersonMatch {
                    contact: Contact {
                        id: ContactId::for_viewer(&viewer, &user_id),
                        user_id,
                        name,
                        lists: Vec::new(),
                    },
                    is_teammate: row.is_teammate,
                    is_agent: row.is_agent,
                })
            })
            .collect())
    }
}

#[cfg(test)]
mod test;
