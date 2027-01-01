use rox_db_migrator::ROX_DB_MIGRATIONS;
use scheduled_action_outbound::pg_initiatives::PgInitiatives;
use sqlx::PgPool;

use super::super::test::{bot, keep_bot};
use super::*;

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn no_bot_looks_whoever_turned_it_on(pool: PgPool) {
    let bot = bot();
    keep_bot(&pool).await;
    sqlx::query(
        "INSERT INTO agent_configs (bot_id, instructions, harness, default_model, channel_scope, is_coding) VALUES ($1, '', 'in-memory', 'test', 'all', false)",
    )
    .bind(bot.bot_id.as_uuid())
    .execute(&pool)
    .await
    .unwrap();
    let open: Arc<dyn InitiativeStore> = Arc::new(PgInitiatives::new(pool));
    let (owner, id, now) = (&bot.owner, bot.bot_id, Utc::now());
    let plan = InitiativePlan {
        weekends: true,
        ..InitiativePlan::default()
    };

    // Turned on before the server closed them.
    assert!(
        open.set(owner, id, true, &plan)
            .await
            .unwrap()
            .unwrap()
            .enabled
    );
    assert_eq!(open.enabled().await.unwrap().len(), 1);

    let closed = open_when(false, Arc::clone(&open));
    assert!(closed.enabled().await.unwrap().is_empty());
    assert!(!closed.is_on(id).await.unwrap());
    assert!(!closed.take_day(id, now.date_naive(), now).await.unwrap());
    let took = closed.take_event_look(id, now.date_naive(), 3, now, now);
    assert!(!took.await.unwrap());
    let read = closed.get(owner, id).await.unwrap().unwrap();
    assert!(!read.enabled && read.unavailable);
    // Where looks are served privately it is the store itself.
    let served = open_when(true, Arc::clone(&open));
    let read = served.get(owner, id).await.unwrap().unwrap();
    assert!(read.enabled && !read.unavailable);

    // Turning it on says it stays off, and keeps the plan.
    let set = closed.set(owner, id, true, &plan).await.unwrap().unwrap();
    assert!(!set.enabled);
    assert!(set.plan.weekends);
    assert!(open.enabled().await.unwrap().is_empty());
}
