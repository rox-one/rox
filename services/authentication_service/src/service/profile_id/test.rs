use rox_db_client::user::account::{AccountStatus, ensure_account_link_in_tx};
use rox_db_migrator::ROX_DB_MIGRATIONS;
use sqlx::{Pool, Postgres};
use uuid::Uuid;

use super::profile_id_for_email;
use crate::service::webauthn::{
    get_account_passkey_state_for_email, resolve_or_ensure_account_id_for_email,
};

const OPAQUE: &str = "macro|0b6d9d0e-2f1c-4f0e-9a51-6f1f5d8f7a10@people.example.com";

async fn insert_account(db: &Pool<Postgres>, id: &str, address: &str) -> Uuid {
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
    rox_user_id
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_profile_is_found_by_the_address_it_signs_in_with(db: Pool<Postgres>) {
    insert_account(&db, OPAQUE, "ada@example.com").await;

    assert_eq!(
        profile_id_for_email(&db, " Ada@Example.com ")
            .await
            .unwrap(),
        OPAQUE
    );
    assert_eq!(
        profile_id_for_email(&db, "New@example.com").await.unwrap(),
        "macro|new@example.com"
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn an_account_whose_id_holds_no_address_signs_in_by_its_address(db: Pool<Postgres>) {
    let rox_user_id = insert_account(&db, OPAQUE, "ada@example.com").await;
    let mut tx = db.begin().await.unwrap();
    let account_id =
        ensure_account_link_in_tx(&mut tx, rox_user_id, OPAQUE, AccountStatus::Active, true)
            .await
            .unwrap();
    tx.commit().await.unwrap();

    assert_eq!(
        resolve_or_ensure_account_id_for_email(&db, "ada@example.com")
            .await
            .unwrap(),
        Some(account_id)
    );
    assert_eq!(
        get_account_passkey_state_for_email(&db, "ada@example.com")
            .await
            .unwrap()
            .account_id,
        Some(account_id)
    );
}
