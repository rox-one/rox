use rox_db_migrator::ROX_DB_MIGRATIONS;

use super::*;
use crate::browser_access::test::{OWNER, Rig, rig};

const CHAT: Uuid = Uuid::from_u128(1);

fn owner() -> RoxUserIdStr<'static> {
    RoxUserIdStr::try_from(OWNER.to_owned()).unwrap()
}

async fn announce(rig: &Rig, store: &PgComputerSessions) -> Option<Uuid> {
    let new = NewComputer {
        bot: rig.bot,
        owner: &owner(),
        agent_session: CHAT,
        run: None,
        price_per_hour_micros: 133_200,
    };
    store.announce(new).await.unwrap()
}

/// Calls made together turn on one computer, and the next waits until that one
/// is off.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_bot_has_one_computer_at_a_time(pool: PgPool) {
    let rig = rig(pool).await;
    let store = PgComputerSessions::new(rig.pool.clone());
    let first = announce(&rig, &store).await.unwrap();
    assert_eq!(announce(&rig, &store).await, None);
    assert_eq!(store.open_of(rig.bot).await.unwrap(), None);

    assert!(store.opened(first, "host-1").await.unwrap());
    assert!(!store.opened(first, "host-2").await.unwrap());
    let open = store.open_of(rig.bot).await.unwrap().unwrap();
    assert_eq!((open.id, open.host_id.as_str()), (first, "host-1"));
    assert_eq!((open.bot, open.agent_session), (rig.bot, CHAT));
    assert_eq!(store.all_open().await.unwrap(), [open]);
    // One that came on isn't forgotten as one that didn't.
    store.forget_unopened(first).await.unwrap();
    assert_eq!(announce(&rig, &store).await, None);

    store.closed(first).await.unwrap();
    assert_eq!(store.open_of(rig.bot).await.unwrap(), None);
    assert_eq!(store.unpaid().await.unwrap(), [first]);
    assert!(store.exists(rig.bot, first).await.unwrap());
    let second = announce(&rig, &store).await.unwrap();
    store.forget_unopened(second).await.unwrap();
    assert!(!store.exists(rig.bot, second).await.unwrap());
}

/// While its owner has the computer the bot can't use it, and a computer that
/// is off is nobody's.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn the_bot_waits_while_its_owner_has_the_computer(pool: PgPool) {
    let rig = rig(pool).await;
    let store = PgComputerSessions::new(rig.pool.clone());
    let id = announce(&rig, &store).await.unwrap();
    store.opened(id, "host-1").await.unwrap();
    assert_eq!(store.use_by_bot(id).await.unwrap(), Some(0));
    assert!(store.was_the_bots(id, 0).await.unwrap());
    assert!(!store.start_giving_back(id).await.unwrap());
    assert!(!store.give_back(id).await.unwrap());

    assert!(store.take(id).await.unwrap());
    let since = store.open_of(rig.bot).await.unwrap().unwrap().taken_at;
    assert!(store.take(id).await.unwrap());
    let open = store.open_of(rig.bot).await.unwrap().unwrap();
    assert!(since.is_some());
    assert_eq!(open.taken_at, since);
    assert_eq!(store.use_by_bot(id).await.unwrap(), None);
    assert!(!store.was_the_bots(id, 1).await.unwrap());

    // Taken over again while it is given back: it stays the owner's.
    assert!(store.start_giving_back(id).await.unwrap());
    assert!(store.open_of(rig.bot).await.unwrap().unwrap().handing_back);
    assert!(store.take(id).await.unwrap());
    assert!(!store.give_back(id).await.unwrap());
    assert!(store.start_giving_back(id).await.unwrap());
    assert!(store.give_back(id).await.unwrap());

    // The bot can tell that its owner had it.
    assert!(!store.was_the_bots(id, 0).await.unwrap());
    assert_eq!(store.use_by_bot(id).await.unwrap(), Some(1));
    assert!(store.was_the_bots(id, 1).await.unwrap());
    store.closed(id).await.unwrap();
    assert!(!store.was_the_bots(id, 1).await.unwrap());
    assert!(!store.take(id).await.unwrap());
    assert_eq!(store.use_by_bot(id).await.unwrap(), None);
}

/// What never came on goes soon, what is paid for a day later, and nothing that
/// is on or unpaid.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn only_what_is_over_is_swept(pool: PgPool) {
    let rig = rig(pool).await;
    let store = PgComputerSessions::new(rig.pool.clone());
    let now = Utc::now();
    let id = announce(&rig, &store).await.unwrap();
    store.sweep(now).await.unwrap();
    assert!(store.exists(rig.bot, id).await.unwrap());
    store.sweep(now + TimeDelta::minutes(11)).await.unwrap();
    assert!(!store.exists(rig.bot, id).await.unwrap());

    let id = announce(&rig, &store).await.unwrap();
    store.opened(id, "host-1").await.unwrap();
    store.sweep(now + TimeDelta::days(9)).await.unwrap();
    store.closed(id).await.unwrap();
    store.sweep(now + TimeDelta::days(9)).await.unwrap();
    assert!(store.exists(rig.bot, id).await.unwrap());
    sqlx::query!(
        "UPDATE bot_computer_sessions SET finished_at = now() WHERE id = $1",
        id
    )
    .execute(&rig.pool)
    .await
    .unwrap();
    store.sweep(now + TimeDelta::hours(23)).await.unwrap();
    assert!(store.exists(rig.bot, id).await.unwrap());
    store.sweep(now + TimeDelta::hours(25)).await.unwrap();
    assert!(!store.exists(rig.bot, id).await.unwrap());
}
