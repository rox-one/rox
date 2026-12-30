use rox_db_migrator::ROX_DB_MIGRATIONS;
use sqlx::PgPool;

use super::*;

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn an_account_has_its_stored_address_and_anyone_else_the_one_in_their_id(
    pool: PgPool,
) -> anyhow::Result<()> {
    let id = RoxUserIdStr::parse_from_str("macro|opaque-id@people.example.com")?;
    let subject = uuid::Uuid::from_u128(1);
    sqlx::query(
        "INSERT INTO rox_user (id, username, email, stripe_customer_id) VALUES ($1, $2, $2, $2)",
    )
    .bind(subject)
    .bind("person@acme.com")
    .execute(&pool)
    .await?;

    assert_eq!(
        account_email(&pool, &id).await?.as_ref(),
        "opaque-id@people.example.com"
    );

    sqlx::query(r#"INSERT INTO "User" (id, email, rox_user_id) VALUES ($1, $2, $3)"#)
        .bind(id.as_ref())
        .bind("Person@Acme.com")
        .bind(subject)
        .execute(&pool)
        .await?;

    assert_eq!(account_email(&pool, &id).await?.as_ref(), "person@acme.com");
    Ok(())
}
