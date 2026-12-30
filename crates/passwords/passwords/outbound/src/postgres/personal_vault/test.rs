use rox_db_migrator::ROX_DB_MIGRATIONS;
use rox_user_id::user_id::RoxUserIdStr;

use super::*;

async fn insert_user(pool: &PgPool, id: &str, number: u128) {
    let subject = Uuid::from_u128(number);
    let email = format!("person{number}@example.test");
    sqlx::query(
        "INSERT INTO rox_user (id, username, email, stripe_customer_id) VALUES ($1, $2, $2, $2)",
    )
    .bind(subject)
    .bind(&email)
    .execute(pool)
    .await
    .unwrap();
    sqlx::query(r#"INSERT INTO "User" (id, email, rox_user_id) VALUES ($1, $2, $3)"#)
        .bind(id)
        .bind(&email)
        .bind(subject)
        .execute(pool)
        .await
        .unwrap();
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_stored_vault_follows_its_account_to_a_new_id_and_is_nobody_elses(pool: PgPool) {
    let old = RoxUserIdStr::parse_from_str("macro|person@example.test").unwrap();
    let new = RoxUserIdStr::parse_from_str("macro|opaque-id@people.example.test").unwrap();
    let vault = personal_vault_id(old.as_ref());
    insert_user(&pool, old.as_ref(), 1).await;

    // Without a row, the number is the one derived from the id.
    assert_eq!(personal_vault(&pool, &old).await.unwrap(), Some(vault));

    sqlx::query("INSERT INTO personal_password_vaults (user_id, vault_id) VALUES ($1, $2)")
        .bind(old.as_ref())
        .bind(vault.0)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query(r#"UPDATE "User" SET id = $1 WHERE id = $2"#)
        .bind(new.as_ref())
        .bind(old.as_ref())
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(personal_vault(&pool, &new).await.unwrap(), Some(vault));

    // A later account with the old id does not get the vault stored for the first.
    insert_user(&pool, old.as_ref(), 2).await;
    assert_eq!(personal_vault(&pool, &old).await.unwrap(), None);
}
