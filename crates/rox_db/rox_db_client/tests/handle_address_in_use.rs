//! A handle whose `@rox.one` address someone signs in with, or an owner has
//! invited, cannot be claimed by anyone else.

use chrono::Duration;
use rox_db_client::user::handles::{HandleError, claim_handle_for_team, reserve_handle};
use rox_db_migrator::ROX_DB_MIGRATIONS;
use sqlx::PgPool;
use uuid::Uuid;

async fn invite(db: &PgPool, email: &str, ends_at: &str) {
    sqlx::query(
        r#"INSERT INTO owner_invitations
               (invitation_id, command_id, created_by, created_at, email, display_name,
                plan_tier, ends_at, delivery_id)
           VALUES (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(),
                   now() - interval '2 days', $1, 'Lin', 'rox_pilot',
                   now() + $2::interval, gen_random_uuid())"#,
    )
    .bind(email)
    .bind(ends_at)
    .execute(db)
    .await
    .expect("invitation");
}

async fn refused(db: &PgPool, handle: &str) -> bool {
    let reserved = reserve_handle(db, handle, Uuid::new_v4(), Duration::minutes(15)).await;
    let team = claim_handle_for_team(db, Uuid::new_v4(), handle).await;
    match (reserved, team) {
        (Err(HandleError::AlreadyTaken), Err(HandleError::AlreadyTaken)) => true,
        (Ok(_), _) => false,
        other => panic!("{other:?}"),
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn an_invited_address_keeps_its_handle_while_the_invitation_is_open(db: PgPool) {
    invite(&db, "invited@rox.one", "1 day").await;
    invite(&db, "lapsed@rox.one", "-1 day").await;

    assert!(refused(&db, "invited").await);
    assert!(!refused(&db, "lapsed").await);
    assert!(!refused(&db, "stranger").await);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_login_address_keeps_its_handle(db: PgPool) {
    sqlx::query("INSERT INTO rox_user (id, username, email, stripe_customer_id) VALUES (gen_random_uuid(), 'lin', 'signsin@rox.one', 'cus_lin')")
        .execute(&db)
        .await
        .expect("user");

    assert!(refused(&db, "signsin").await);
}
