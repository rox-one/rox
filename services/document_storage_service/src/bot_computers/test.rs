//! A bot's computer over the database, at a host that turns nothing on.

use std::sync::Mutex;
use std::time::Duration;

use bots_core::{
    browser_access::RoxHosts,
    computer_screens::{
        BotComputerScreenMode, BotComputerState, ComputerControl, ComputerScreenError,
    },
};
use extension_packages::bot_computer::{ComputerError, Ran, ScreenUse};
use rox_db_migrator::ROX_DB_MIGRATIONS;
use rox_user_id::user_id::RoxUserIdStr;
use serde_json::{Value, json};
use uuid::Uuid;

use super::service::StepEnd;
use super::*;
use crate::bot_machines::WorkingBot;

const BOT: BotId = BotId::new_from_uuid(Uuid::from_u128(0xb001));

fn owner() -> RoxUserIdStr<'static> {
    RoxUserIdStr::try_from("macro|bot-owner@example.com".to_owned()).unwrap()
}

#[derive(Clone, Copy)]
enum Meanwhile {
    Takes,
    TakesAndHandsBack,
    TakesAndCloses,
    StartsToHandBack,
}

/// Turns on `host-1`, `host-2` and so on, and notes what is done there.
#[derive(Default)]
struct FakeHost {
    lifetimes: Mutex<Vec<Duration>>,
    closed: Mutex<Vec<String>>,
    screens_ended: Mutex<usize>,
    /// What every call fails with now.
    fails: Mutex<Option<ComputerError>>,
    /// What the owner does while the next call to the host is under way.
    meanwhile: Mutex<Option<(PgPool, Uuid, Meanwhile)>>,
}

impl FakeHost {
    fn answer<T>(&self, answer: T) -> Result<T, ComputerError> {
        match self.fails.lock().unwrap().clone() {
            Some(error) => Err(error),
            None => Ok(answer),
        }
    }

    fn fail(&self, error: Option<ComputerError>) {
        *self.fails.lock().unwrap() = error;
    }

    async fn let_the_owner_act(&self) {
        let Some((pool, id, act)) = self.meanwhile.lock().unwrap().take() else {
            return;
        };
        let store = PgComputerSessions::new(pool);
        assert!(store.take(id).await.unwrap());
        match act {
            Meanwhile::Takes => {}
            Meanwhile::TakesAndHandsBack => {
                assert!(store.start_giving_back(id).await.unwrap());
                assert!(store.give_back(id).await.unwrap());
            }
            Meanwhile::TakesAndCloses => store.closed(id).await.unwrap(),
            Meanwhile::StartsToHandBack => assert!(store.start_giving_back(id).await.unwrap()),
        }
    }
}

impl ComputerHost for FakeHost {
    async fn open(&self, _: Uuid, lifetime: Duration) -> Result<String, ComputerError> {
        let mut lifetimes = self.lifetimes.lock().unwrap();
        lifetimes.push(lifetime);
        self.answer(format!("host-{}", lifetimes.len()))
    }

    async fn run(
        &self,
        _: &str,
        _: &str,
        _: &[&str],
        _: Duration,
        _: usize,
    ) -> Result<Ran, ComputerError> {
        self.let_the_owner_act().await;
        self.answer(Ran {
            stdout: b"b3V0".to_vec(),
            exit_code: Some(0),
            ..Ran::default()
        })
    }

    async fn check(&self, _: &str) -> Result<(), ComputerError> {
        self.answer(())
    }

    async fn screen(&self, computer: &str, for_use: ScreenUse) -> Result<String, ComputerError> {
        self.let_the_owner_act().await;
        self.answer(format!("https://{computer}.example/#{for_use:?}"))
    }

    async fn end_screens(&self, _: &str) -> Result<(), ComputerError> {
        self.answer(())?;
        *self.screens_ended.lock().unwrap() += 1;
        Ok(())
    }

    async fn close(&self, computer: &str) -> Result<(), ComputerError> {
        self.answer(())?;
        self.closed.lock().unwrap().push(computer.to_owned());
        Ok(())
    }
}

struct Rig {
    pool: PgPool,
    host: Arc<FakeHost>,
    computers: BotComputerService<FakeHost>,
}

async fn rig(pool: PgPool) -> Rig {
    sqlx::raw_sql(
        r#"
        INSERT INTO rox_user (id, username, email, stripe_customer_id)
            VALUES ('00000000-0000-0000-0000-00000000a001', 'owner', 'bot-owner@example.com', 'stripe');
        INSERT INTO "User" (id, email, rox_user_id)
            VALUES ('macro|bot-owner@example.com', 'bot-owner@example.com', '00000000-0000-0000-0000-00000000a001');
        INSERT INTO bots (id, kind, name, handle, has_agent, owner_user_id)
            VALUES ('00000000-0000-0000-0000-00000000b001', 'owned', 'Mail', 'mail', true, 'macro|bot-owner@example.com');
        INSERT INTO agent_configs (bot_id, instructions, harness, default_model, channel_scope, is_coding)
            VALUES ('00000000-0000-0000-0000-00000000b001', '', 'in-memory', 'test', 'all', false);
        "#,
    )
    .execute(&pool)
    .await
    .unwrap();
    let host = Arc::new(FakeHost::default());
    let access = Arc::new(BrowserAccess::new(
        PgBrowserAccess::new(pool.clone()),
        RoxHosts::new(["rox.example".to_owned()]),
    ));
    let computers = BotComputerService {
        host: host.clone(),
        db: pool.clone(),
        store: PgComputerSessions::new(pool.clone()),
        access,
        sessions: PgBotSessions::new(pool.clone()),
        limits: run_admission(pool.clone()),
        price_per_hour_micros: 120_000,
    };
    Rig {
        pool,
        host,
        computers,
    }
}

/// The bot in a conversation.
fn talking() -> WorkingBot {
    WorkingBot {
        bot: BOT,
        agent_session: Uuid::from_u128(0xe001),
        run: None,
        held_to_limit: false,
    }
}

impl Rig {
    async fn step(&self, working: WorkingBot, tool: &str, input: Value) -> StepEnd {
        self.computers
            .step(&owner(), working, tool, &input)
            .await
            .unwrap()
    }

    async fn open(&self) -> Uuid {
        let end = self.step(talking(), "computer-open", json!({})).await;
        assert!(matches!(end, StepEnd::Done(_)), "{end:?}");
        self.computers.current(BOT).await.unwrap().unwrap().id
    }

    async fn run(&self) -> StepEnd {
        let input = json!({ "command": "true" });
        self.step(talking(), "computer-run", input).await
    }

    /// Move the computer `id` back in time.
    async fn passed(&self, id: Uuid, on_for_secs: i32, idle_secs: i32) {
        sqlx::query!(
            "UPDATE bot_computer_sessions
             SET opened_at = now() - make_interval(secs => $2),
                 last_used_at = now() - make_interval(secs => $3)
             WHERE id = $1",
            id,
            f64::from(on_for_secs),
            f64::from(idle_secs),
        )
        .execute(&self.pool)
        .await
        .unwrap();
    }

    fn meanwhile(&self, id: Uuid, act: Meanwhile) {
        *self.host.meanwhile.lock().unwrap() = Some((self.pool.clone(), id, act));
    }

    async fn look_after(&self) {
        self.computers.look_after_all().await.unwrap();
    }

    /// What computers cost the owner, in micro-dollars, and in how many entries.
    async fn charged(&self) -> (i64, i64) {
        let row = sqlx::query!(
            r#"
            SELECT ROUND(COALESCE(SUM(total), 0)::numeric * 1000000)::bigint AS "micros!",
                   COUNT(*) AS "entries!"
            FROM ai_usage
            WHERE feature = 'bot_background' AND bot_id = $1 AND model = $2
            "#,
            BOT.as_uuid(),
            ai_usage_core::COMPUTER_TIME,
        )
        .fetch_one(&self.pool)
        .await
        .unwrap();
        (row.micros, row.entries)
    }

    fn closed(&self) -> Vec<String> {
        self.host.closed.lock().unwrap().clone()
    }
}

fn is_refused(end: &StepEnd, code: &str) -> bool {
    matches!(end, StepEnd::Refused(reason) if reason.starts_with(code))
}

#[test]
fn bots_have_computers_only_with_a_key() {
    for key in [None, Some(""), Some(" "), Some("two words")] {
        assert!(e2b(key).is_none(), "{key:?}");
    }
    assert!(e2b(Some("e2b_key")).is_some());
}

/// The host ends it even if this service never comes back.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_bot_has_one_computer_which_one_conversation_uses(pool: PgPool) {
    let rig = rig(pool).await;
    assert!(is_refused(&rig.run().await, "computer_off"));
    rig.open().await;
    assert_eq!(
        *rig.host.lifetimes.lock().unwrap(),
        [Duration::from_secs(58 * 60)]
    );
    assert!(matches!(rig.run().await, StepEnd::Done(_)));
    let again = rig.step(talking(), "computer-open", json!({})).await;
    assert!(is_refused(&again, "computer_open"), "{again:?}");

    let elsewhere = WorkingBot {
        agent_session: Uuid::from_u128(0xe002),
        ..talking()
    };
    for tool in ["computer-open", "computer-screen", "computer-close"] {
        let end = rig.step(elsewhere, tool, json!({})).await;
        assert!(is_refused(&end, "computer_busy"), "{tool}: {end:?}");
    }

    for _ in 0..2 {
        let end = rig.step(talking(), "computer-close", json!({})).await;
        assert!(matches!(end, StepEnd::Done(_)), "{end:?}");
    }
    assert_eq!(rig.closed(), ["host-1"]);
    let end = rig.step(elsewhere, "computer-open", json!({})).await;
    assert!(matches!(end, StepEnd::Done(_)), "{end:?}");
}

/// What a computer that never came on had set aside is free again.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_computer_that_does_not_come_on_leaves_nothing(pool: PgPool) {
    let rig = rig(pool).await;
    rig.host.fail(Some(ComputerError::Busy));
    let end = rig.step(talking(), "computer-open", json!({})).await;
    assert!(is_refused(&end, "computer_busy"), "{end:?}");
    let left = sqlx::query_scalar!(r#"SELECT count(*) AS "left!" FROM bot_computer_sessions"#)
        .fetch_one(&rig.pool)
        .await
        .unwrap();
    assert_eq!(left, 0);
    rig.host.fail(None);
    rig.open().await;
}

/// An hour costs $0.12, and every second is paid for once.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn time_is_charged_as_it_goes_and_the_rest_at_the_end(pool: PgPool) {
    let rig = rig(pool).await;
    let id = rig.open().await;
    rig.look_after().await;
    assert_eq!(rig.charged().await, (0, 0));

    rig.passed(id, 1_200, 0).await;
    rig.look_after().await;
    let (so_far, entries) = rig.charged().await;
    assert!((40_000..40_200).contains(&so_far), "{so_far}");
    assert_eq!(entries, 1);
    rig.passed(id, 1_260, 0).await;
    rig.look_after().await;
    assert_eq!(rig.charged().await, (so_far, 1));

    rig.computers.close(BOT, id).await.unwrap();
    rig.computers.close(BOT, id).await.unwrap();
    rig.look_after().await;
    let (total, entries) = rig.charged().await;
    assert!((42_000..42_200).contains(&total), "{total}");
    assert_eq!(entries, 2);
    assert_eq!(rig.closed(), ["host-1"]);
}

/// Idle, on for too long, or its bot paused: each is a reason to turn it off.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_computer_is_turned_off_in_time(pool: PgPool) {
    let rig = rig(pool).await;
    let id = rig.open().await;
    rig.passed(id, 700, 590).await;
    rig.look_after().await;
    assert!(rig.closed().is_empty());
    rig.passed(id, 700, 601).await;
    rig.look_after().await;
    assert_eq!(rig.closed().len(), 1);

    // The owner's turn isn't idle, but it ends with the computer's time.
    let id = rig.open().await;
    rig.computers.take_over(BOT, id).await.unwrap();
    rig.passed(id, 3_000, 2_000).await;
    rig.look_after().await;
    assert_eq!(rig.closed().len(), 1);
    rig.passed(id, 3_301, 2_000).await;
    assert!(rig.computers.current(BOT).await.unwrap().is_none());
    rig.look_after().await;
    assert_eq!(rig.closed().len(), 2);

    rig.open().await;
    sqlx::query!(
        "UPDATE bots SET paused_at = now(), paused_by = 'owner' WHERE id = $1",
        BOT.as_uuid()
    )
    .execute(&rig.pool)
    .await
    .unwrap();
    assert!(is_refused(&rig.run().await, "bot_paused"));
    rig.look_after().await;
    assert_eq!(rig.closed().len(), 3);
}

/// Its host may be out of reach. The time it can't have been on isn't charged.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_computer_nobody_can_turn_off_ends_at_its_host(pool: PgPool) {
    let rig = rig(pool).await;
    let id = rig.open().await;
    rig.host.fail(Some(ComputerError::Unavailable));
    rig.passed(id, 3_310, 0).await;
    rig.look_after().await;
    assert!(
        PgComputerSessions::new(rig.pool.clone())
            .open_of(BOT)
            .await
            .unwrap()
            .is_some()
    );
    rig.passed(id, 9_000, 0).await;
    rig.look_after().await;
    assert!(
        PgComputerSessions::new(rig.pool.clone())
            .open_of(BOT)
            .await
            .unwrap()
            .is_none()
    );
    // 58 minutes.
    let (total, _) = rig.charged().await;
    assert_eq!(total, 116_000);
}

/// A computer that is gone at its host ends here too, and the next one opens.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_computer_that_is_gone_is_noticed(pool: PgPool) {
    let rig = rig(pool).await;
    rig.open().await;
    rig.host.fail(Some(ComputerError::Gone));
    assert!(is_refused(&rig.run().await, "computer_off"));
    rig.host.fail(None);
    let id = rig.open().await;
    rig.host.fail(Some(ComputerError::Gone));
    let looked = rig
        .computers
        .screen(BOT, id, BotComputerScreenMode::View)
        .await;
    assert!(matches!(looked, Err(ComputerScreenError::Closed)));
    assert!(rig.computers.current(BOT).await.unwrap().is_none());

    // Nobody has to use it for that.
    rig.host.fail(None);
    rig.open().await;
    rig.host.fail(Some(ComputerError::Gone));
    rig.look_after().await;
    assert!(rig.computers.current(BOT).await.unwrap().is_none());
}

/// The owner takes the computer and turns it off during a step: what the step
/// saw isn't the bot's. Stopping the bot doesn't fail over its computer, which
/// is turned off later.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_computer_that_ends_early_tells_nothing_and_holds_nothing_up(pool: PgPool) {
    let rig = rig(pool).await;
    let id = rig.open().await;
    rig.meanwhile(id, Meanwhile::TakesAndCloses);
    let end = rig.step(talking(), "computer-screen", json!({})).await;
    assert!(is_refused(&end, "computer_off"), "{end:?}");

    rig.open().await;
    rig.host.fail(Some(ComputerError::Unavailable));
    rig.computers.close_all(BOT).await.unwrap();
    assert!(rig.computers.current(BOT).await.unwrap().is_some());
}

/// While the owner has it, the bot sees nothing of it, and nobody keeps the
/// mouse once it is handed back.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn the_owner_takes_over_and_hands_back(pool: PgPool) {
    let rig = rig(pool).await;
    let id = rig.open().await;
    let control = BotComputerScreenMode::Control;
    let refused = rig.computers.screen(BOT, id, control).await;
    assert!(matches!(refused, Err(ComputerScreenError::NotTaken)));
    let refused = rig.computers.hand_back(BOT, id).await;
    assert!(matches!(refused, Err(ComputerScreenError::NotTaken)));

    // In the middle of a step: its answer may show what the owner does or did.
    rig.meanwhile(id, Meanwhile::TakesAndHandsBack);
    let end = rig.step(talking(), "computer-screen", json!({})).await;
    assert!(is_refused(&end, "owner_had_it"), "{end:?}");
    rig.meanwhile(id, Meanwhile::Takes);
    let end = rig.step(talking(), "computer-screen", json!({})).await;
    assert!(is_refused(&end, "owner_has_it"), "{end:?}");
    rig.computers.take_over(BOT, id).await.unwrap();
    let state = rig.computers.current(BOT).await.unwrap().unwrap().state;
    assert_eq!(state, BotComputerState::Taken);
    for tool in ["computer-run", "computer-close"] {
        let end = rig
            .step(talking(), tool, json!({ "command": "true" }))
            .await;
        assert!(is_refused(&end, "owner_has_it"), "{tool}: {end:?}");
    }
    let link = rig.computers.screen(BOT, id, control).await.unwrap();
    assert_eq!(link.into_secret_url(), "https://host-1.example/#Control");

    // Nobody gets control while it is being given back.
    rig.meanwhile(id, Meanwhile::StartsToHandBack);
    for _ in 0..2 {
        let late = rig.computers.screen(BOT, id, control).await;
        assert!(matches!(late, Err(ComputerScreenError::NotTaken)));
    }

    // The owner keeps it when the links can't be ended.
    rig.host.fail(Some(ComputerError::Unavailable));
    let handed = rig.computers.hand_back(BOT, id).await;
    assert!(matches!(handed, Err(ComputerScreenError::Unavailable)));
    assert!(is_refused(&rig.run().await, "owner_has_it"));
    rig.host.fail(None);
    rig.computers.screen(BOT, id, control).await.unwrap();
    rig.computers.hand_back(BOT, id).await.unwrap();
    assert_eq!(*rig.host.screens_ended.lock().unwrap(), 1);
    assert!(matches!(rig.run().await, StepEnd::Done(_)));

    let other = rig.computers.take_over(BOT, Uuid::from_u128(1)).await;
    assert!(matches!(other, Err(ComputerScreenError::NotFound)));
    rig.computers.close_all(BOT).await.unwrap();
    rig.computers.close_all(BOT).await.unwrap();
    assert_eq!(rig.closed(), ["host-1"]);
    let late = rig.computers.take_over(BOT, id).await;
    assert!(matches!(late, Err(ComputerScreenError::Closed)));
}
