//! People whose account id is not built from their address.

use super::current_ids;
use crate::repository::DbContactsRepository;
use contacts_core::{
    models::{
        list::{ContactList, InboxProvider, InboxSource},
        people::{NamedPeopleQuery, PeopleSearchLimit, PersonMatch},
        query::ContactLookup,
    },
    ports::{ContactListReader, ContactListRepository},
};
use rox_db_migrator::ROX_DB_MIGRATIONS;
use rox_user_id::user_id::RoxUserIdStr;
use sqlx::PgPool;
use sqlx::types::Uuid;

const ACCOUNT: &str = "macro|01980000-0000-7000-8000-00000000000a@people.rox.internal";
const ADDRESS: &str = "nia@example.com";
const GMAIL_INBOX: Uuid = Uuid::from_u128(0x00000000_0000_4000_a000_000000000001);

fn id(id: &str) -> RoxUserIdStr<'static> {
    RoxUserIdStr::try_from(id.to_owned()).unwrap()
}

fn viewer() -> RoxUserIdStr<'static> {
    id("macro|v@example.com")
}

/// An account whose id says nothing of its address, with no profile name.
async fn add_account(pool: &PgPool) {
    sqlx::query(
        "INSERT INTO rox_user (id, username, email, stripe_customer_id)
         VALUES ('00000000-0000-4000-8000-00000000000a', 'nia', $1, 'cus_current_ids')",
    )
    .bind(ADDRESS)
    .execute(pool)
    .await
    .unwrap();
    sqlx::query(
        r#"INSERT INTO "User" (id, email, rox_user_id)
           VALUES ($1, $2, '00000000-0000-4000-8000-00000000000a')"#,
    )
    .bind(ACCOUNT)
    .bind(ADDRESS)
    .execute(pool)
    .await
    .unwrap();
}

/// The viewer's mailbox gains the person's address.
async fn meet_by_mail(repository: &DbContactsRepository) -> Vec<RoxUserIdStr<'static>> {
    let inbox = InboxSource {
        owner: viewer(),
        link_id: GMAIL_INBOX,
        provider: InboxProvider::Gmail,
    };
    repository
        .record_inbox_contacts(&inbox, &[id("macro|nia@example.com")])
        .await
        .unwrap()
}

fn people(found: Vec<PersonMatch>) -> Vec<(String, String)> {
    found
        .into_iter()
        .map(|found| (found.contact.user_id.to_string(), found.contact.address))
        .collect()
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "../directory/fixtures", scripts("people_search"))
)]
async fn an_id_built_from_an_address_is_the_id_of_its_account(pool: PgPool) {
    add_account(&pool).await;
    let ids = [
        id("macro|t@example.com"),
        id("macro|nia@example.com"),
        id("macro|nobody@example.com"),
        id(ACCOUNT),
    ];
    // The account is named twice, and listed where it came first.
    assert_eq!(
        current_ids(&pool, &ids).await.unwrap(),
        [
            id("macro|t@example.com"),
            id(ACCOUNT),
            id("macro|nobody@example.com"),
        ]
    );
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "../directory/fixtures", scripts("people_search"))
)]
async fn a_person_met_by_mail_or_invited_is_listed_by_their_account(pool: PgPool) {
    add_account(&pool).await;
    let repository = DbContactsRepository::new(pool.clone());

    assert_eq!(meet_by_mail(&repository).await, [id(ACCOUNT)]);
    assert!(
        repository
            .record_invite(&viewer(), &id("macro|nia@example.com"))
            .await
            .unwrap()
    );

    let lookup = ContactLookup::new(vec![id("macro|nia@example.com")]).unwrap();
    assert_eq!(
        repository
            .lookup_listed_contacts(viewer(), &lookup)
            .await
            .unwrap(),
        [id(ACCOUNT)]
    );
    let lists = repository
        .contact_lists(viewer(), &ContactLookup::new(vec![id(ACCOUNT)]).unwrap())
        .await
        .unwrap();
    assert_eq!(lists.len(), 1);
    assert!(lists[0].lists.contains(&ContactList::Gmail));
    assert!(lists[0].lists.contains(&ContactList::Invited));
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "../directory/fixtures", scripts("people_search"))
)]
async fn a_person_is_found_and_named_by_their_accounts_address(pool: PgPool) {
    add_account(&pool).await;
    let repository = DbContactsRepository::new(pool.clone());
    meet_by_mail(&repository).await;
    let limit = PeopleSearchLimit::new(10).unwrap();
    let nia = [(ACCOUNT.to_owned(), ADDRESS.to_owned())];

    let search = |text: &'static str| repository.search_listed_people(viewer(), text, limit);
    assert_eq!(people(search("nia@exa").await.unwrap()), nia);
    // The made-up address in the id finds nobody.
    assert!(search("people.rox.internal").await.unwrap().is_empty());

    // Nameless, so named by their address before the @.
    let query = NamedPeopleQuery::new("nia").unwrap();
    let named = repository.name_listed_people(viewer(), &query, limit);
    assert_eq!(people(named.await.unwrap()), nia);
}
