use rox_db_migrator::ROX_DB_MIGRATIONS;
use uuid::Uuid;

use super::*;

/// A person with a claimed handle, who may choose to be written to at it.
async fn person(db: &PgPool, email: &str, handle: &str, show_rox_email: bool) -> Uuid {
    let account = Uuid::now_v7();
    let user = Uuid::now_v7();
    let profile = format!("macro|{email}");
    sqlx::query(
        "INSERT INTO rox_user (id, username, email, stripe_customer_id) VALUES ($1, $2, $2, $2)",
    )
    .bind(user)
    .bind(email)
    .execute(db)
    .await
    .unwrap();
    sqlx::query(r#"INSERT INTO "User" (id, email, rox_user_id) VALUES ($1, $2, $3)"#)
        .bind(&profile)
        .bind(email)
        .bind(user)
        .execute(db)
        .await
        .unwrap();
    sqlx::query("INSERT INTO accounts (id) VALUES ($1)")
        .bind(account)
        .execute(db)
        .await
        .unwrap();
    sqlx::query("INSERT INTO account_user_links (account_id, user_profile_id) VALUES ($1, $2)")
        .bind(account)
        .bind(&profile)
        .execute(db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO handles (normalized, owner_kind, account_id, state)
         VALUES ($1, 'account', $2, 'active')",
    )
    .bind(handle)
    .bind(account)
    .execute(db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO public_profiles (owner_kind, owner_id, display_name, show_rox_email)
         VALUES ('account', $1, $2, $3)",
    )
    .bind(account)
    .bind(handle)
    .bind(show_rox_email)
    .execute(db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO rox_mailboxes (account_id, handle, state, inbound_ready)
         VALUES ($1, $2, 'inbound_ready', true)",
    )
    .bind(account)
    .bind(handle)
    .execute(db)
    .await
    .unwrap();
    account
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_person_has_the_rox_address_of_their_active_handle(db: PgPool) {
    person(&db, "lin.private@example.com", "lin", true).await;
    person(&db, "grace@example.com", "grace", false).await;
    let retired = person(&db, "ada.private@example.com", "ada", true).await;
    sqlx::query("UPDATE handles SET state = 'retired' WHERE account_id = $1")
        .bind(retired)
        .execute(&db)
        .await
        .unwrap();

    // A profile is made on first use: Max has a handle and none yet.
    let max = person(&db, "max@example.com", "max", true).await;
    sqlx::query("DELETE FROM public_profiles WHERE owner_id = $1")
        .bind(max)
        .execute(&db)
        .await
        .unwrap();

    // Bo chose to be written to, but his mailbox is not made yet.
    let bo = person(&db, "bo@example.com", "bo", true).await;
    sqlx::query("DELETE FROM rox_mailboxes WHERE account_id = $1")
        .bind(bo)
        .execute(&db)
        .await
        .unwrap();

    let addresses = PgPersonAddresses::new(db)
        .rox_addresses(&[
            "macro|lin.private@example.com".to_owned(),
            "macro|grace@example.com".to_owned(),
            "macro|ada.private@example.com".to_owned(),
            "macro|max@example.com".to_owned(),
            "macro|bo@example.com".to_owned(),
            "macro|nobody@example.com".to_owned(),
        ])
        .await
        .unwrap();

    let own = |id: &str, address: &str, takes_mail| {
        let address = address.to_owned();
        (
            id.to_owned(),
            Some(RoxAddress {
                address,
                takes_mail,
            }),
        )
    };
    assert_eq!(
        addresses,
        HashMap::from([
            own("macro|lin.private@example.com", "lin@rox.one", true),
            own("macro|grace@example.com", "grace@rox.one", false),
            own("macro|max@example.com", "max@rox.one", false),
            own("macro|bo@example.com", "bo@rox.one", false),
            ("macro|ada.private@example.com".to_owned(), None),
        ])
    );
}
