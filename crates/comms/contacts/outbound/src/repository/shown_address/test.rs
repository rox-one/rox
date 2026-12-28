//! People found by the Rox address they are shown by.

use crate::{gateway::ConnectionGatewayNotifier, repository::DbContactsRepository};
use contacts_core::{
    models::people::{NamedPeopleQuery, PeopleSearchLimit},
    ports::{ContactListReader, PeopleNamingService},
    service::ContactsDomainService,
};
use rox_db_migrator::ROX_DB_MIGRATIONS;
use rox_user_id::user_id::RoxUserIdStr;
use sqlx::PgPool;

const VIEWER: &str = "v@example.com";

/// Shows `email`'s account by the Rox address of `handle`, unless not `shown`.
async fn show_by_handle(pool: &PgPool, email: &str, handle: &str, shown: bool) {
    let account = sqlx::types::Uuid::now_v7();
    let id = format!("macro|{email}");
    sqlx::query("INSERT INTO accounts (id) VALUES ($1)")
        .bind(account)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO account_user_links (account_id, user_profile_id) VALUES ($1, $2)")
        .bind(account)
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO handles (normalized, owner_kind, account_id, state)
         VALUES ($1, 'account', $2, 'active')",
    )
    .bind(handle)
    .bind(account)
    .execute(pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO public_profiles (owner_kind, owner_id, show_rox_email)
         VALUES ('account', $1, $2)",
    )
    .bind(account)
    .bind(shown)
    .execute(pool)
    .await
    .unwrap();
}

/// Whom `text` names for the viewer, in both directories.
async fn named(pool: &PgPool, text: &str) -> [Vec<String>; 2] {
    let viewer = || RoxUserIdStr::try_from_email(VIEWER).unwrap();
    let query = NamedPeopleQuery::new(text).unwrap();
    let limit = PeopleSearchLimit::new(10).unwrap();
    let legacy = ContactsDomainService {
        repository: DbContactsRepository::new(pool.clone()),
        notifier: None::<ConnectionGatewayNotifier>,
    }
    .people_named(viewer(), &query, limit)
    .await
    .unwrap();
    let listed = DbContactsRepository::new(pool.clone())
        .name_listed_people(viewer(), &query, limit)
        .await
        .unwrap();
    [legacy, listed].map(|people| {
        people
            .into_iter()
            .map(|person| person.contact.user_id.to_string())
            .collect()
    })
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "../directory/fixtures", scripts("people_search"))
)]
async fn a_known_person_is_found_by_the_address_they_are_shown_by(pool: PgPool) {
    let none: [Vec<String>; 2] = [vec![], vec![]];
    show_by_handle(&pool, "t@example.com", "lin", true).await;
    show_by_handle(&pool, "a@example.com", "grace", false).await;
    show_by_handle(&pool, "x@example.com", "stranger", true).await;

    let found = ["macro|t@example.com".to_owned()];
    assert_eq!(named(&pool, "lin@rox.one").await, [&found, &found]);
    assert_eq!(named(&pool, " Lin@ROX.one ").await, [&found, &found]);

    // The profile does not show the address, so it is not theirs to be found by.
    assert_eq!(named(&pool, "grace@rox.one").await, none);
    // The viewer does not know this person, and is not told who they are.
    assert_eq!(named(&pool, "stranger@rox.one").await, none);
    assert_eq!(named(&pool, "nobody@rox.one").await, none);
}
