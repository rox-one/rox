use rox_db_migrator::ROX_DB_MIGRATIONS;
use uuid::Uuid;

use super::*;

/// A person with a claimed handle, who may choose to be shown by it.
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
    account
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn only_people_who_chose_it_are_shown_by_their_active_rox_address(db: PgPool) {
    person(&db, "lin.private@example.com", "lin", true).await;
    person(&db, "grace@example.com", "grace", false).await;
    let retired = person(&db, "ada.private@example.com", "ada", true).await;
    sqlx::query("UPDATE handles SET state = 'retired' WHERE account_id = $1")
        .bind(retired)
        .execute(&db)
        .await
        .unwrap();

    let chosen = PgPersonAddresses::new(db)
        .chosen_addresses(&[
            "macro|lin.private@example.com".to_owned(),
            "macro|grace@example.com".to_owned(),
            "macro|ada.private@example.com".to_owned(),
        ])
        .await
        .unwrap();

    assert_eq!(
        chosen,
        HashMap::from([(
            "macro|lin.private@example.com".to_owned(),
            "lin@rox.one".to_owned()
        )])
    );
}
