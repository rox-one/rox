//! A platform owner can move from a protected name to a short issued one. The
//! new name keeps working for that owner only, and the old one stays closed.

use chrono::Duration;
use rox_db_client::user::claim_handle::{ClaimHandleError, claim_handle};
use rox_db_client::user::handles::{
    HandleError, claim_handle_for_account_in_tx, claim_handle_for_team_in_tx,
    owns_protected_handle_in_tx, reserve_handle,
};
use rox_db_migrator::ROX_DB_MIGRATIONS;
use rox_user_id::handle::MailboxHandle;
use sqlx::PgPool;
use uuid::Uuid;

async fn person(db: &PgPool, username: &str, email: &str) -> (Uuid, Uuid) {
    let (user, account) = (Uuid::new_v4(), Uuid::new_v4());
    sqlx::query(
        "INSERT INTO rox_user (id, username, email, stripe_customer_id) VALUES ($1, $2, $3, $4)",
    )
    .bind(user)
    .bind(username)
    .bind(email)
    .bind(format!("cus_{user}"))
    .execute(db)
    .await
    .expect("user");
    sqlx::query("INSERT INTO accounts (id, status, plan_tier) VALUES ($1, 'active', 'rox_pilot')")
        .bind(account)
        .execute(db)
        .await
        .expect("account");
    sqlx::query(
        "INSERT INTO account_user_links (account_id, rox_user_id, user_profile_id, is_primary)
         VALUES ($1, $2, $3, TRUE)",
    )
    .bind(account)
    .bind(user)
    .bind(format!("macro|{email}"))
    .execute(db)
    .await
    .expect("link");
    (user, account)
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn the_owner_keeps_the_new_name_and_the_old_one_stays_closed(db: PgPool) {
    let (owner, account) = person(&db, "ssh", "owner@example.com").await;
    let (other, other_account) = person(&db, "other@example.com", "other@example.com").await;
    sqlx::query(
        "INSERT INTO handles (normalized, owner_kind, account_id, state)
         VALUES ('ssh', 'account', $1, 'active')",
    )
    .bind(account)
    .execute(&db)
    .await
    .expect("old name");

    // The change itself is made in the database, never through a claim.
    for statement in [
        "UPDATE handles SET state = 'retired' WHERE account_id = $1",
        "INSERT INTO handles (normalized, owner_kind, account_id, state)
         VALUES ('hi', 'account', $1, 'active')",
        "UPDATE rox_user SET username = 'hi'
         WHERE id = (SELECT rox_user_id FROM account_user_links WHERE account_id = $1)",
    ] {
        sqlx::query(statement)
            .bind(account)
            .execute(&db)
            .await
            .expect("rename");
    }

    let hi = MailboxHandle::parse_issued("hi").expect("issued name");
    let ssh = MailboxHandle::parse("ssh").expect("existing name");
    let mut conn = db.acquire().await.expect("connection");

    assert!(
        owns_protected_handle_in_tx(&mut conn, owner, &hi)
            .await
            .unwrap()
    );
    claim_handle_for_account_in_tx(&mut conn, account, &hi, None, None)
        .await
        .expect("the owner signs in again");

    for (user, account) in [(owner, account), (other, other_account)] {
        assert!(
            !owns_protected_handle_in_tx(&mut conn, user, &ssh)
                .await
                .unwrap()
        );
        assert!(
            claim_handle_for_account_in_tx(&mut conn, account, &ssh, None, None)
                .await
                .is_err()
        );
        assert!(matches!(
            claim_handle(&db, &user.to_string(), &ssh).await,
            Err(ClaimHandleError::Taken)
        ));
    }
    assert!(
        !owns_protected_handle_in_tx(&mut conn, other, &hi)
            .await
            .unwrap()
    );
    assert!(claim_handle(&db, &other.to_string(), &hi).await.is_err());
    for name in [&hi, &ssh] {
        assert!(matches!(
            claim_handle_for_account_in_tx(&mut conn, other_account, name, None, None).await,
            Err(HandleError::InvalidOrReserved)
        ));
        assert!(matches!(
            claim_handle_for_team_in_tx(&mut conn, Uuid::new_v4(), name).await,
            Err(HandleError::InvalidOrReserved)
        ));
        assert!(matches!(
            reserve_handle(&db, name.as_str(), Uuid::new_v4(), Duration::minutes(15)).await,
            Err(HandleError::InvalidOrReserved)
        ));
    }
}
