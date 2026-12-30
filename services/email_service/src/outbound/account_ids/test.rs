use super::*;
use rox_db_migrator::ROX_DB_MIGRATIONS;

async fn account(db: &sqlx::PgPool, id: &str, email: &str) {
    let user = rox_uuid::generate_uuid_v7();
    sqlx::query(
        "INSERT INTO rox_user (id, username, email, stripe_customer_id) VALUES ($1, $2, $3, $4)",
    )
    .bind(user)
    .bind(id)
    .bind(email)
    .bind(format!("cus_{user}"))
    .execute(db)
    .await
    .unwrap();
    sqlx::query(r#"INSERT INTO "User" (id, email, rox_user_id) VALUES ($1, $2, $3)"#)
        .bind(id)
        .bind(email)
        .bind(user)
        .execute(db)
        .await
        .unwrap();
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn an_address_becomes_the_id_of_the_account_that_signs_in_with_it(db: sqlx::PgPool) {
    account(&db, "macro|0198@people.example", "ann@example.com").await;
    account(&db, "macro|bob@example.com", "bob@example.com").await;
    let addresses = ["Ann@Example.com", "bob@example.com", "stranger@example.com"];
    let accounts = accounts_by_address(&db, &addresses.map(str::to_owned))
        .await
        .unwrap();
    assert_eq!(accounts.len(), 2);
    assert_eq!(
        accounts["ann@example.com"].as_ref(),
        "macro|0198@people.example"
    );
    assert_eq!(
        accounts["bob@example.com"].as_ref(),
        "macro|bob@example.com"
    );

    for (address, expected) in [
        ("ann@example.com", "macro|0198@people.example"),
        ("stranger@example.com", "macro|stranger@example.com"),
    ] {
        let id = RoxUserIdStr::try_from_email(address).unwrap();
        assert_eq!(account_or(&db, id).await.unwrap().as_ref(), expected);
    }
}
