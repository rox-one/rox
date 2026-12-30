use super::*;
use crate::{gateway::ConnectionGatewayNotifier, repository::DbContactsRepository};
use contacts_core::{
    models::{
        page::ContactPageSize,
        query::{ContactLookup, ContactSearch},
    },
    ports::ContactDirectory,
    service::{ContactsDomainService, directory::ContactsDirectoryService},
};
use rox_db_migrator::ROX_DB_MIGRATIONS;
use std::sync::Arc;

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "fixtures", scripts("directory_names"))
)]
async fn enriched_pages_preserve_profile_precedence_and_private_address_book_names(pool: PgPool) {
    let service = ContactsDirectoryService::new(
        Arc::new(ContactsDomainService {
            repository: DbContactsRepository::new(pool.clone()),
            notifier: None::<ConnectionGatewayNotifier>,
        }),
        Arc::new(DbContactsRepository::new(pool.clone())),
        DbContactNames::new(pool.clone()),
    );
    let first = service
        .contact_page(
            RoxUserIdStr::try_from_email("first@example.com").unwrap(),
            None,
            ContactPageSize::DEFAULT,
        )
        .await
        .unwrap();
    let second = service
        .contact_page(
            RoxUserIdStr::try_from_email("second@example.com").unwrap(),
            None,
            ContactPageSize::DEFAULT,
        )
        .await
        .unwrap();
    assert_eq!(
        first
            .contacts
            .iter()
            .map(|c| (c.user_id.email_str(), c.name.as_deref()))
            .collect::<Vec<_>>(),
        [
            ("external@example.com", Some("First Private")),
            ("first@example.com", None),
            ("profile@example.com", Some("Profile")),
            ("unknown@example.com", None),
        ]
    );
    assert_eq!(
        second
            .contacts
            .iter()
            .map(|c| (c.user_id.email_str(), c.name.as_deref()))
            .collect::<Vec<_>>(),
        [
            ("external@example.com", Some("Second Private")),
            ("profile@example.com", Some("Profile")),
            ("second@example.com", None),
        ]
    );
    assert_ne!(first.contacts[0].id, second.contacts[0].id);
    assert!(first.next_cursor.is_none());
    assert!(second.next_cursor.is_none());
    let search = ContactSearch::new("first private").unwrap();
    let first_matches = service
        .search_contacts(
            RoxUserIdStr::try_from_email("first@example.com").unwrap(),
            &search,
            None,
            ContactPageSize::DEFAULT,
        )
        .await
        .unwrap();
    assert_eq!(first_matches.contacts.len(), 1);
    assert_eq!(
        first_matches.contacts[0].user_id.email_str(),
        "external@example.com"
    );
    let second_matches = service
        .search_contacts(
            RoxUserIdStr::try_from_email("second@example.com").unwrap(),
            &search,
            None,
            ContactPageSize::DEFAULT,
        )
        .await
        .unwrap();
    assert!(second_matches.contacts.is_empty());
    assert!(second_matches.next_cursor.is_none());
    let lookup = ContactLookup::new(
        [
            "profile@example.com",
            "second@example.com",
            "unknown@example.com",
            "first@example.com",
        ]
        .map(|email| RoxUserIdStr::try_from_email(email).unwrap())
        .to_vec(),
    )
    .unwrap();
    let resolved = service
        .lookup_contacts(
            RoxUserIdStr::try_from_email("first@example.com").unwrap(),
            &lookup,
        )
        .await
        .unwrap();
    assert_eq!(
        resolved
            .iter()
            .map(|contact| contact.user_id.email_str())
            .collect::<Vec<_>>(),
        [
            "profile@example.com",
            "unknown@example.com",
            "first@example.com"
        ]
    );
    assert_eq!(resolved[0].id, first.contacts[2].id);
    sqlx::query!("UPDATE rox_user_info SET first_name = 'Renamed' WHERE rox_user_id = '00000000-0000-4000-8000-000000000103'")
        .execute(&pool).await.unwrap();
    let renamed = service
        .contact_page(
            RoxUserIdStr::try_from_email("first@example.com").unwrap(),
            None,
            ContactPageSize::DEFAULT,
        )
        .await
        .unwrap();
    assert_eq!(renamed.contacts[2].name.as_deref(), Some("Renamed"));
    assert_eq!(renamed.contacts[2].id, first.contacts[2].id);
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "fixtures", scripts("directory_names"))
)]
async fn canonical_lookup_keeps_paged_identity_and_viewer_private_names_for_legacy_edges(
    pool: PgPool,
) {
    sqlx::query!(
        "DELETE FROM contacts_connections
         WHERE user1 IN ('macro|external@example.com', 'macro|first@example.com', 'macro|profile@example.com')
           AND user2 IN ('macro|first@example.com', 'macro|second@example.com', 'macro|profile@example.com')"
    ).execute(&pool).await.unwrap();
    sqlx::query!(
        "INSERT INTO contacts_connections(user1, user2) VALUES
         ('macro|EXTERNAL@example.com', 'macro|first@example.com'),
         ('macro|EXTERNAL@example.com', 'macro|second@example.com'),
         ('macro|first@example.com', 'macro|profile@EXAMPLE.COM'),
         ('macro|profile@EXAMPLE.COM', 'macro|second@example.com')"
    )
    .execute(&pool)
    .await
    .unwrap();
    let service = ContactsDirectoryService::new(
        Arc::new(ContactsDomainService {
            repository: DbContactsRepository::new(pool.clone()),
            notifier: None::<ConnectionGatewayNotifier>,
        }),
        Arc::new(DbContactsRepository::new(pool.clone())),
        DbContactNames::new(pool),
    );
    let lookup = ContactLookup::new(
        ["external@example.com", "profile@example.com"]
            .map(|email| RoxUserIdStr::try_from_email(email).unwrap())
            .to_vec(),
    )
    .unwrap();
    let mut contact_ids = Vec::new();
    for (email, expected_name) in [
        ("first@example.com", "First Private"),
        ("second@example.com", "Second Private"),
    ] {
        let viewer = RoxUserIdStr::try_from_email(email).unwrap();
        let page = service
            .contact_page(viewer.clone(), None, ContactPageSize::DEFAULT)
            .await
            .unwrap();
        let resolved = service.lookup_contacts(viewer, &lookup).await.unwrap();
        assert_eq!(resolved.len(), 2);
        assert_eq!(resolved[0].name.as_deref(), Some(expected_name));
        assert_eq!(resolved[1].name.as_deref(), Some("Profile"));
        for contact in &resolved {
            let paged = page
                .contacts
                .iter()
                .find(|row| row.user_id == contact.user_id)
                .unwrap();
            assert_eq!(contact.id, paged.id);
            assert_eq!(contact.name, paged.name);
        }
        contact_ids.push(resolved[0].id);
    }
    assert_ne!(contact_ids[0], contact_ids[1]);
    assert!(
        service
            .lookup_contacts(
                RoxUserIdStr::try_from_email("stranger@example.com").unwrap(),
                &lookup
            )
            .await
            .unwrap()
            .is_empty()
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn name_reads_are_bounded_and_empty_batches_are_valid(pool: PgPool) {
    let reader = DbContactNames::new(pool);
    let viewer = RoxUserIdStr::try_from_email("viewer@example.com").unwrap();
    assert!(
        reader
            .contact_names(viewer.clone(), &[])
            .await
            .unwrap()
            .is_empty()
    );
    assert!(
        reader
            .contact_names(viewer.clone(), &vec![viewer; 501])
            .await
            .is_err()
    );
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "fixtures", scripts("directory_names"))
)]
async fn a_nameless_person_is_named_by_their_rox_handle(pool: PgPool) {
    // `first` has no name, `profile` has one.
    for (email, handle) in [
        ("first@example.com", "lin"),
        ("profile@example.com", "unused"),
    ] {
        sqlx::raw_sql(&format!(
            "WITH account AS (INSERT INTO accounts (id) VALUES (gen_random_uuid()) RETURNING id),
                  link AS (
                      INSERT INTO account_user_links (account_id, user_profile_id)
                      SELECT id, 'macro|{email}' FROM account
                  ),
                  handle AS (
                      INSERT INTO handles (normalized, owner_kind, account_id, state)
                      SELECT '{handle}', 'account', id, 'active' FROM account
                  )
             INSERT INTO public_profiles (owner_kind, owner_id, show_rox_email)
             SELECT 'account', id, false FROM account"
        ))
        .execute(&pool)
        .await
        .unwrap();
    }
    let names: Vec<_> = DbContactNames::new(pool)
        .contact_names(
            RoxUserIdStr::try_from_email("second@example.com").unwrap(),
            &[
                "first@example.com",
                "profile@example.com",
                "second@example.com",
            ]
            .map(|email| RoxUserIdStr::try_from_email(email).unwrap()),
        )
        .await
        .unwrap()
        .into_iter()
        .map(|name| (name.user_id.email_str().to_owned(), name.display_name()))
        .collect();
    assert_eq!(names.len(), 3);
    for (email, expected) in [
        ("first@example.com", Some("lin")),
        ("profile@example.com", Some("Profile")),
        ("second@example.com", None),
    ] {
        let (_, name) = names.iter().find(|(id, _)| id == email).unwrap();
        assert_eq!(name.as_deref(), expected, "{email}");
    }
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "fixtures", scripts("directory_names"))
)]
async fn a_person_is_named_by_the_address_of_their_account_not_by_their_id(pool: PgPool) {
    const ACCOUNT: &str = "macro|01980000-0000-7000-8000-00000000000a@people.rox.internal";
    sqlx::query(
        "INSERT INTO rox_user (id, username, email, stripe_customer_id)
         VALUES ('00000000-0000-4000-8000-00000000010a', 'external', 'external@example.com',
                 'cus_fixture_external')",
    )
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query(
        r#"INSERT INTO "User" (id, email, rox_user_id)
           VALUES ($1, 'External@example.com', '00000000-0000-4000-8000-00000000010a')"#,
    )
    .bind(ACCOUNT)
    .execute(&pool)
    .await
    .unwrap();

    let names = DbContactNames::new(pool)
        .contact_names(
            RoxUserIdStr::try_from_email("first@example.com").unwrap(),
            &[RoxUserIdStr::try_from(ACCOUNT.to_owned()).unwrap()],
        )
        .await
        .unwrap();
    assert_eq!(names.len(), 1);
    assert_eq!(names[0].display_name().as_deref(), Some("First Private"));
    assert_eq!(names[0].address, "external@example.com");
}
