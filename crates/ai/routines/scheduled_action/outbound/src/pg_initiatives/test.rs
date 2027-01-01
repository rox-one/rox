use rox_db_migrator::ROX_DB_MIGRATIONS;

use scheduled_action_core::initiative::answers::{AnswerStore as _, Posted};
use scheduled_action_core::initiative::signals::SignalKind;

use super::*;
use crate::pg_bot_routines::test::insert_agent;
use crate::pg_scheduled_action_repo::test::{
    USER_A, USER_B, give_account, insert_user, set_account_status,
};

pub(super) fn user(id: &'static str) -> RoxUserIdStr<'static> {
    RoxUserIdStr::parse_from_str(id).unwrap()
}

fn day(day: &str) -> NaiveDate {
    day.parse().unwrap()
}

/// Noon of `day`.
pub(super) fn noon(day: &str) -> DateTime<Utc> {
    format!("{day}T12:00:00Z").parse().unwrap()
}

pub(super) async fn turn(
    store: &PgInitiatives,
    owner: &RoxUserIdStr<'static>,
    bot: BotId,
    enabled: bool,
) -> Option<Initiative> {
    let plan = InitiativePlan::default();
    store.set(owner, bot, enabled, &plan).await.unwrap()
}

/// A personal bot of `USER_A`, and an agent of theirs that isn't one.
pub(super) async fn agents(pool: &PgPool) -> (BotId, BotId) {
    insert_user(pool, USER_A).await;
    insert_user(pool, USER_B).await;
    let bot = insert_agent(pool, USER_A, "ada", "in_memory").await;
    sqlx::query!(
        "UPDATE bots SET personal = TRUE WHERE id = $1",
        bot.as_uuid()
    )
    .execute(pool)
    .await
    .unwrap();
    let agent = insert_agent(pool, USER_A, "coder", "in_memory").await;
    (bot, agent)
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn it_is_off_until_the_owner_turns_it_on(pool: PgPool) {
    let (bot, agent) = agents(&pool).await;
    let store = PgInitiatives::new(pool.clone());
    assert_eq!(
        store.get(&user(USER_A), bot).await.unwrap(),
        Some(Initiative::default())
    );
    assert!(store.enabled().await.unwrap().is_empty());
    assert!(!store.is_on(bot).await.unwrap());

    for (owner, id) in [(USER_B, bot), (USER_A, agent)] {
        assert_eq!(store.get(&user(owner), id).await.unwrap(), None);
        let set = turn(&store, &user(owner), id, true).await;
        assert_eq!(set, None);
    }

    let on = turn(&store, &user(USER_A), bot, true).await;
    assert!(on.unwrap().enabled);
    let enabled = store.enabled().await.unwrap();
    assert_eq!(enabled.len(), 1);
    assert_eq!(enabled[0].bot_id, bot);
    assert_eq!(enabled[0].owner, user(USER_A));

    let off = turn(&store, &user(USER_A), bot, false).await;
    assert!(!off.unwrap().enabled);
    assert!(!store.is_on(bot).await.unwrap());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_day_is_taken_once_and_what_was_proposed_is_kept(pool: PgPool) {
    let (bot, _) = agents(&pool).await;
    let store = PgInitiatives::new(pool.clone());
    assert!(
        !store
            .take_day(bot, day("2026-09-22"), noon("2026-09-22"))
            .await
            .unwrap()
    );
    turn(&store, &user(USER_A), bot, true).await;
    assert!(
        store
            .take_day(bot, day("2026-09-22"), noon("2026-09-22"))
            .await
            .unwrap()
    );
    assert!(
        !store
            .take_day(bot, day("2026-09-22"), noon("2026-09-22"))
            .await
            .unwrap()
    );
    assert!(
        store
            .take_day(bot, day("2026-09-23"), noon("2026-09-23"))
            .await
            .unwrap()
    );

    let at = "2026-09-23T13:00:00Z".parse().unwrap();
    let posted = Posted {
        message_id: rox_uuid::Uuid::from_u128(1),
        text: "Answer Bea".into(),
    };
    store.brought(bot, &posted, &[], at).await.unwrap();
    let kept = store.enabled().await.unwrap().remove(0);
    assert_eq!(kept.last_day, Some(day("2026-09-23")));
    assert_eq!(kept.last_look_at, Some(noon("2026-09-23")));
    assert_eq!(kept.recent_proposals, ["Answer Bea"]);
    let view = store.get(&user(USER_A), bot).await.unwrap().unwrap();
    assert_eq!(view.last_proposed_at, Some(at));
    assert_eq!(
        store.last_proposal(bot).await.unwrap().as_deref(),
        Some("Answer Bea")
    );

    store.delete_for_bot(bot).await.unwrap();
    assert_eq!(store.last_proposal(bot).await.unwrap(), None);
    assert!(!store.is_on(bot).await.unwrap());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_paused_or_deleted_bot_does_not_look(pool: PgPool) {
    let (bot, _) = agents(&pool).await;
    let store = PgInitiatives::new(pool.clone());
    turn(&store, &user(USER_A), bot, true).await;
    for change in [
        "UPDATE bots SET paused_at = now(), paused_by = 'owner'",
        "UPDATE bots SET paused_at = NULL, paused_by = NULL, deleted_at = now()",
    ] {
        sqlx::query(change).execute(&pool).await.unwrap();
        assert!(store.enabled().await.unwrap().is_empty(), "{change}");
        assert!(!store.is_on(bot).await.unwrap(), "{change}");
        assert!(
            !store
                .take_day(bot, day("2026-09-22"), noon("2026-09-22"))
                .await
                .unwrap()
        );
    }
    assert_eq!(store.get(&user(USER_A), bot).await.unwrap(), None);
}

/// Closing an account leaves its bots in place, so the closure itself has to
/// stop what they do on their own.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_closed_accounts_bot_does_not_look(pool: PgPool) {
    let (bot, _) = agents(&pool).await;
    let other = insert_agent(&pool, USER_B, "bea", "in_memory").await;
    sqlx::query!(
        "UPDATE bots SET personal = TRUE WHERE id = $1",
        other.as_uuid()
    )
    .execute(&pool)
    .await
    .unwrap();
    let account = give_account(&pool, USER_A, "active").await;
    give_account(&pool, USER_B, "active").await;
    let store = PgInitiatives::new(pool.clone());
    turn(&store, &user(USER_A), bot, true).await;
    turn(&store, &user(USER_B), other, true).await;
    assert_eq!(store.enabled().await.unwrap().len(), 2);

    set_account_status(&pool, account, "closed").await;

    let looking: Vec<_> = store
        .enabled()
        .await
        .unwrap()
        .into_iter()
        .map(|bot| bot.bot_id)
        .collect();
    assert_eq!(looking, [other]);
    // The round may have read it just before the closure.
    assert!(!store.is_on(bot).await.unwrap());
    assert!(
        !store
            .take_day(bot, day("2026-09-22"), noon("2026-09-22"))
            .await
            .unwrap()
    );
    assert!(store.is_on(other).await.unwrap());
    assert!(
        store
            .take_day(other, day("2026-09-22"), noon("2026-09-22"))
            .await
            .unwrap()
    );

    set_account_status(&pool, account, "active").await;
    assert!(store.is_on(bot).await.unwrap());
    assert!(
        store
            .take_day(bot, day("2026-09-22"), noon("2026-09-22"))
            .await
            .unwrap()
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn the_plan_and_the_latest_proposals_are_kept(pool: PgPool) {
    let (bot, _) = agents(&pool).await;
    let store = PgInitiatives::new(pool.clone());
    let plan = InitiativePlan {
        on_schedule: false,
        on_events: true,
        kinds: vec![ProposalKind::Brief, ProposalKind::Insight],
        from_hour: 0,
        until_hour: 24,
        weekends: true,
        event_looks_a_day: 10,
    };
    let owner = user(USER_A);
    let set = store.set(&owner, bot, true, &plan).await.unwrap().unwrap();
    assert_eq!(set.plan, plan);
    let got = store.get(&owner, bot).await.unwrap().unwrap();
    assert_eq!(got, set);
    for number in 1..=8 {
        let posted = Posted {
            message_id: rox_uuid::Uuid::from_u128(number),
            text: number.to_string(),
        };
        store
            .brought(bot, &posted, &[], noon("2026-09-22"))
            .await
            .unwrap();
    }
    let looking = store.enabled().await.unwrap().remove(0);
    assert_eq!(looking.plan, plan);
    assert_eq!(looking.recent_proposals, ["8", "7", "6", "5", "4", "3"]);
}

/// Who turned it on before there was a plan agreed to one look a day.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn an_older_consent_is_not_widened(pool: PgPool) {
    let (bot, _) = agents(&pool).await;
    sqlx::query!(
        "INSERT INTO bot_background_initiative (bot_id, enabled) VALUES ($1, TRUE)",
        bot.as_uuid(),
    )
    .execute(&pool)
    .await
    .unwrap();
    let store = PgInitiatives::new(pool.clone());
    let before = store.get(&user(USER_A), bot).await.unwrap().unwrap();
    let expected = InitiativePlan {
        on_events: false,
        ..InitiativePlan::default()
    };
    assert_eq!(before.plan, expected);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn looks_after_events_are_counted_by_day_and_rest_between(pool: PgPool) {
    let (bot, _) = agents(&pool).await;
    let store = PgInitiatives::new(pool.clone());
    turn(&store, &user(USER_A), bot, true).await;
    let take = |date: &'static str, hours: i64| {
        let now = noon(date) + chrono::Duration::hours(hours);
        let rested = now - chrono::Duration::hours(2);
        store.take_event_look(bot, day(date), 2, rested, now)
    };
    assert!(take("2026-09-22", 0).await.unwrap());
    assert!(!take("2026-09-22", 1).await.unwrap(), "no rest yet");
    assert!(take("2026-09-22", 2).await.unwrap());
    assert!(!take("2026-09-22", 5).await.unwrap(), "both are used");
    assert!(take("2026-09-23", 0).await.unwrap(), "a new day");

    turn(&store, &user(USER_A), bot, false).await;
    assert!(!take("2026-09-24", 0).await.unwrap(), "turned off");
}

fn mail(id: &str, at: DateTime<Utc>) -> Signal {
    Signal {
        kind: SignalKind::Mail,
        entity_type: "email_thread".into(),
        entity_id: id.into(),
        first_at: at,
        at,
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn signals_wait_for_the_bots_that_look_after_events(pool: PgPool) {
    let (bot, _) = agents(&pool).await;
    let store = PgInitiatives::new(pool.clone());
    let owners = [user(USER_A), user(USER_B)];
    let at = noon("2026-09-22");
    let later = at + chrono::Duration::minutes(5);
    assert_eq!(store.add(&owners, &mail("a", at)).await.unwrap(), 0);

    turn(&store, &user(USER_A), bot, true).await;
    // Kafka may bring them out of order and more than once.
    for at in [later, at, later] {
        assert_eq!(store.add(&owners, &mail("a", at)).await.unwrap(), 1);
    }
    let both = Signal {
        first_at: at,
        ..mail("a", later)
    };
    assert_eq!(store.waiting(bot).await.unwrap(), [both.clone()]);
    assert!(store.take(bot, at).await.unwrap().is_empty());
    assert_eq!(store.take(bot, later).await.unwrap(), [both]);
    assert!(store.waiting(bot).await.unwrap().is_empty());

    // What came before the last look was seen in it.
    assert!(store.take_day(bot, day("2026-09-22"), later).await.unwrap());
    assert_eq!(store.add(&owners, &mail("a", at)).await.unwrap(), 0);
    let new = later + chrono::Duration::minutes(1);
    assert_eq!(store.add(&owners, &mail("a", new)).await.unwrap(), 1);
    store.forget_before(new).await.unwrap();
    assert_eq!(store.waiting(bot).await.unwrap().len(), 1);
    store
        .forget_before(new + chrono::Duration::minutes(1))
        .await
        .unwrap();
    assert!(store.waiting(bot).await.unwrap().is_empty());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn turning_events_off_forgets_what_waited(pool: PgPool) {
    let (bot, _) = agents(&pool).await;
    let store = PgInitiatives::new(pool.clone());
    let owner = user(USER_A);
    let without_events = InitiativePlan {
        on_events: false,
        ..InitiativePlan::default()
    };
    let at = noon("2026-09-22");
    for (enabled, plan) in [(true, without_events), (false, InitiativePlan::default())] {
        turn(&store, &owner, bot, true).await;
        store
            .add(std::slice::from_ref(&owner), &mail("a", at))
            .await
            .unwrap();
        // Somebody else can't forget it.
        assert!(
            store
                .set(&user(USER_B), bot, enabled, &plan)
                .await
                .unwrap()
                .is_none()
        );
        assert_eq!(store.waiting(bot).await.unwrap().len(), 1);
        store.set(&owner, bot, enabled, &plan).await.unwrap();
        assert!(store.waiting(bot).await.unwrap().is_empty());
    }
    turn(&store, &owner, bot, true).await;
    store
        .add(std::slice::from_ref(&owner), &mail("a", at))
        .await
        .unwrap();
    store.delete_for_bot(bot).await.unwrap();
    assert!(store.waiting(bot).await.unwrap().is_empty());
}
