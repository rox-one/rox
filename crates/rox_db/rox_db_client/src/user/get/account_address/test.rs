use rox_db_migrator::ROX_DB_MIGRATIONS;
use sqlx::{Pool, Postgres};
use uuid::Uuid;

use super::{sign_in_address, user_id_by_address};

const OPAQUE: &str = "macro|0b6d9d0e-2f1c-4f0e-9a51-6f1f5d8f7a10@people.example.com";

async fn insert_account(db: &Pool<Postgres>, id: &str, address: &str) {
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
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn an_account_is_known_by_its_stored_address(db: Pool<Postgres>) {
    insert_account(&db, OPAQUE, "ada@example.com").await;

    assert_eq!(
        sign_in_address(&db, OPAQUE).await.unwrap(),
        "ada@example.com"
    );
    assert_eq!(
        user_id_by_address(&db, "Ada@Example.com")
            .await
            .unwrap()
            .as_deref(),
        Some(OPAQUE)
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn someone_without_an_account_has_the_address_they_were_invited_by(db: Pool<Postgres>) {
    assert_eq!(
        sign_in_address(&db, "macro|Invited@example.com")
            .await
            .unwrap(),
        "invited@example.com"
    );
    assert_eq!(
        user_id_by_address(&db, "invited@example.com")
            .await
            .unwrap(),
        None
    );
}
