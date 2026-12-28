use rox_db_migrator::ROX_DB_MIGRATIONS;

use super::*;

fn sender(handle: &str) -> MailboxHandle {
    MailboxHandle::parse_issued(handle).unwrap()
}

async fn mailbox(pool: &PgPool, handle: &str, age_days: i32) {
    let account = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO accounts (id, status, plan_tier, created_at)
         VALUES ($1, 'active', 'rox_pilot', now() - make_interval(days => $2))",
    )
    .bind(account)
    .bind(age_days)
    .execute(pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO rox_mailboxes (account_id, handle, state, inbound_ready, outbound_ready)
         VALUES ($1, $2, 'outbound_ready', true, true)",
    )
    .bind(account)
    .bind(handle)
    .execute(pool)
    .await
    .unwrap();
}

async fn earlier_sends(pool: &PgPool, handle: &str, recipients: i64, hours_ago: i32) {
    sqlx::query(
        "INSERT INTO rox_outbound_sends (message_id, sender_handle, recipients, created_at)
         VALUES ($1, $2, $3, now() - make_interval(hours => $4))",
    )
    .bind(Uuid::now_v7())
    .bind(handle)
    .bind(i32::try_from(recipients).unwrap())
    .bind(hours_ago)
    .execute(pool)
    .await
    .unwrap();
}

async fn send(pool: &PgPool, handle: &str, recipients: usize) -> Result<(), SendLimitError> {
    count_outside_recipients(pool, Uuid::now_v7(), &sender(handle), recipients).await
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_mailbox_stops_at_its_daily_limit(pool: PgPool) {
    mailbox(&pool, "maria", 30).await;
    mailbox(&pool, "peter", 30).await;
    earlier_sends(&pool, "maria", DAILY_RECIPIENTS, 25).await;
    earlier_sends(&pool, "maria", DAILY_RECIPIENTS - 1, 1).await;

    assert!(matches!(
        send(&pool, "maria", 2).await,
        Err(SendLimitError::MailboxLimit)
    ));
    send(&pool, "maria", 1).await.unwrap();
    assert!(matches!(
        send(&pool, "maria", 1).await,
        Err(SendLimitError::MailboxLimit)
    ));
    send(&pool, "peter", 1).await.unwrap();
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_new_account_has_a_lower_limit(pool: PgPool) {
    mailbox(&pool, "maria", 1).await;
    earlier_sends(&pool, "maria", NEW_ACCOUNT_DAILY_RECIPIENTS, 1).await;
    assert!(matches!(
        send(&pool, "maria", 1).await,
        Err(SendLimitError::MailboxLimit)
    ));
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn all_mailboxes_together_stop_at_the_daily_limit(pool: PgPool) {
    mailbox(&pool, "maria", 30).await;
    earlier_sends(&pool, "somebody-else", DAILY_RECIPIENTS_OF_ALL, 1).await;
    assert!(matches!(
        send(&pool, "maria", 1).await,
        Err(SendLimitError::ServiceLimit)
    ));
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_repeated_message_is_counted_once(pool: PgPool) {
    mailbox(&pool, "maria", 30).await;
    let message = Uuid::now_v7();
    for recipients in [3, 3, 5] {
        count_outside_recipients(&pool, message, &sender("maria"), recipients)
            .await
            .unwrap();
    }
    let counted: i64 = sqlx::query_scalar("SELECT sum(recipients) FROM rox_outbound_sends")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(counted, 5);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn sends_at_the_same_time_do_not_pass_the_limit(pool: PgPool) {
    mailbox(&pool, "maria", 30).await;
    earlier_sends(&pool, "maria", DAILY_RECIPIENTS - 3, 1).await;
    let sent = futures::future::join_all((0..8).map(|_| send(&pool, "maria", 1)))
        .await
        .into_iter()
        .filter(Result::is_ok)
        .count();
    assert_eq!(sent, 3);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_message_has_a_bounded_number_of_recipients(pool: PgPool) {
    mailbox(&pool, "maria", 30).await;
    assert!(matches!(
        send(&pool, "maria", RECIPIENTS_PER_MESSAGE + 1).await,
        Err(SendLimitError::TooManyRecipients)
    ));
    send(&pool, "maria", RECIPIENTS_PER_MESSAGE).await.unwrap();
}
