use rox_db_migrator::ROX_DB_MIGRATIONS;
use sqlx::PgPool;
use uuid::Uuid;

use super::{accounts_by_address, shown_people};

const JANE: &str = "macro|0b6d9d0e-2f1c-4f0e-9a51-6f1f5d8f7a10@people.example.com";
const LEE: &str = "macro|lee@example.com";

async fn insert_account(db: &PgPool, id: &str, address: &str, handle: Option<&str>) {
    let rox_user_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO rox_user (id, username, email, stripe_customer_id) VALUES ($1, $2, $2, $3)",
    )
    .bind(rox_user_id)
    .bind(address)
    .bind(format!("stripe_{rox_user_id}"))
    .execute(db)
    .await
    .unwrap();
    sqlx::query(r#"INSERT INTO "User" (id, email, rox_user_id) VALUES ($1, $2, $3)"#)
        .bind(id)
        .bind(address)
        .bind(rox_user_id)
        .execute(db)
        .await
        .unwrap();
    let Some(handle) = handle else { return };
    let account_id = Uuid::now_v7();
    sqlx::query("INSERT INTO accounts (id, status) VALUES ($1, 'active')")
        .bind(account_id)
        .execute(db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO account_user_links (account_id, rox_user_id, user_profile_id, is_primary) \
         VALUES ($1, $2, $3, TRUE)",
    )
    .bind(account_id)
    .bind(rox_user_id)
    .bind(id)
    .execute(db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO handles (normalized, owner_kind, state, account_id) \
         VALUES ($1, 'account', 'active', $2)",
    )
    .bind(handle)
    .bind(account_id)
    .execute(db)
    .await
    .unwrap();
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn an_exported_person_never_shows_the_sign_in_address_and_imports_back(db: PgPool) {
    insert_account(&db, JANE, "jane@example.com", Some("jane")).await;
    insert_account(&db, LEE, "lee@example.com", None).await;

    let ids = [JANE, LEE, "macro|guest@example.org"].map(str::to_owned);
    let shown = shown_people(&db, &ids).await.unwrap();
    assert_eq!(shown[JANE], "jane@rox.one");
    assert_eq!(shown[LEE], "lee");
    assert_eq!(shown.len(), 2, "someone without an account is absent");

    let typed = ["jane@rox.one", "jane@example.com", "lee@example.com"].map(str::to_owned);
    let accounts = accounts_by_address(&db, &typed).await.unwrap();
    assert_eq!(accounts["jane@rox.one"], JANE);
    assert_eq!(accounts["jane@example.com"], JANE);
    assert_eq!(accounts["lee@example.com"], LEE);
}
