use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

use super::proposals::Proposal;
use super::settings::ProposalKind;
use super::signals::{InitiativeSignals, Notified};
use super::*;
use crate::block_reasons::{BlockReason, RoutinePriority};
use crate::bot_limits::fakes::{DOLLAR, World, owner};

const ZONE: &str = "America/New_York";

/// 10:00 in New York on a Tuesday.
fn morning() -> DateTime<Utc> {
    "2026-09-22T14:00:00Z".parse().unwrap()
}

/// One bot's initiative, and what it wrote and posted.
struct Bots {
    world: Arc<World>,
    bot: BotId,
    enabled: AtomicBool,
    paused: AtomicBool,
    plan: Mutex<InitiativePlan>,
    last_day: Mutex<Option<NaiveDate>>,
    last_look_at: Mutex<Option<DateTime<Utc>>>,
    event_looks: Mutex<Vec<NaiveDate>>,
    signals: Mutex<Vec<Signal>>,
    recent: Mutex<Vec<String>>,
    /// What the writer proposes.
    proposes: Mutex<Vec<Proposal>>,
    /// Runs between the writer's two steps.
    between: Mutex<Option<Box<dyn Fn(&Bots) + Send>>>,
    looks: Mutex<Vec<Look>>,
    /// Whether the writer got to its last step.
    finished: AtomicBool,
    posted: Mutex<Vec<String>>,
}

fn proposal(kind: ProposalKind, title: &str) -> Proposal {
    Proposal {
        kind,
        title: title.into(),
        text: "She asked on Friday.".into(),
        offer: Some("Write the answer.".into()),
    }
}

fn bots() -> Arc<Bots> {
    let world = Arc::new(World::default());
    Arc::new(Bots {
        bot: world.bot(),
        world,
        enabled: AtomicBool::new(true),
        paused: AtomicBool::new(false),
        plan: Mutex::default(),
        last_day: Mutex::default(),
        last_look_at: Mutex::default(),
        event_looks: Mutex::default(),
        signals: Mutex::default(),
        recent: Mutex::default(),
        proposes: Mutex::new(vec![proposal(ProposalKind::Scenario, "Answer Ada")]),
        between: Mutex::default(),
        looks: Mutex::default(),
        finished: AtomicBool::new(false),
        posted: Mutex::default(),
    })
}

impl Bots {
    fn initiatives(self: &Arc<Self>) -> Initiatives {
        Initiatives::new(
            Arc::clone(self) as _,
            Arc::clone(self) as _,
            self.world.keeper(),
            Arc::clone(self) as _,
            Arc::clone(self) as _,
            Arc::clone(self) as _,
        )
    }

    async fn look(self: &Arc<Self>, now: DateTime<Utc>) {
        self.initiatives().run_due(now).await.unwrap();
    }

    fn looks(&self) -> usize {
        self.looks.lock().unwrap().len()
    }

    /// Mail `id` reached the owner at `at`.
    async fn mail(self: &Arc<Self>, id: &str, at: DateTime<Utc>) {
        self.reached("new_email", id, at).await;
    }

    async fn reached(self: &Arc<Self>, notification_type: &str, id: &str, at: DateTime<Utc>) {
        let notified = Notified {
            recipients: vec![owner()],
            sender: None,
            notification_type: notification_type.into(),
            direct: false,
            entity_type: "email_thread".into(),
            entity_id: id.into(),
            at,
        };
        let signals = InitiativeSignals::new(Arc::clone(self) as _);
        signals.note(&notified).await.unwrap();
    }

    /// Whether a look was for events, and for which items.
    fn last_events(&self) -> Option<Vec<String>> {
        match self.looks.lock().unwrap().last()? {
            Look::Scheduled => None,
            Look::Events(signals) => {
                Some(signals.iter().map(|one| one.entity_id.clone()).collect())
            }
        }
    }

    fn posted(&self) -> Vec<String> {
        self.posted.lock().unwrap().clone()
    }

    fn view(&self) -> Initiative {
        Initiative {
            enabled: self.enabled.load(Ordering::SeqCst),
            plan: self.plan.lock().unwrap().clone(),
            last_day: *self.last_day.lock().unwrap(),
            last_proposed_at: None,
        }
    }
}

#[async_trait::async_trait]
impl InitiativeStore for Bots {
    async fn get(&self, _: &RoxUserIdStr<'static>, bot: BotId) -> Result<Option<Initiative>> {
        Ok((bot == self.bot).then(|| self.view()))
    }

    async fn set(
        &self,
        _: &RoxUserIdStr<'static>,
        bot: BotId,
        enabled: bool,
        plan: &InitiativePlan,
    ) -> Result<Option<Initiative>> {
        if bot != self.bot {
            return Ok(None);
        }
        self.enabled.store(enabled, Ordering::SeqCst);
        *self.plan.lock().unwrap() = plan.clone();
        Ok(Some(self.view()))
    }

    async fn enabled(&self) -> Result<Vec<InitiativeBot>> {
        if !self.is_on(self.bot).await? {
            return Ok(Vec::new());
        }
        Ok(vec![InitiativeBot {
            bot_id: self.bot,
            owner: owner(),
            name: "Ada".into(),
            instructions: String::new(),
            last_day: *self.last_day.lock().unwrap(),
            plan: self.plan.lock().unwrap().clone(),
            last_look_at: *self.last_look_at.lock().unwrap(),
            recent_proposals: self.recent.lock().unwrap().clone(),
        }])
    }

    async fn take_day(&self, _: BotId, day: NaiveDate, now: DateTime<Utc>) -> Result<bool> {
        let mut last = self.last_day.lock().unwrap();
        let new = last.is_none_or(|last| last < day);
        if new {
            *last = Some(day);
            *self.last_look_at.lock().unwrap() = Some(now);
        }
        Ok(new)
    }

    async fn take_event_look(
        &self,
        _: BotId,
        day: NaiveDate,
        most: u8,
        _: DateTime<Utc>,
        now: DateTime<Utc>,
    ) -> Result<bool> {
        let mut looks = self.event_looks.lock().unwrap();
        if looks.iter().filter(|one| **one == day).count() >= usize::from(most) {
            return Ok(false);
        }
        looks.push(day);
        *self.last_look_at.lock().unwrap() = Some(now);
        Ok(true)
    }

    async fn is_on(&self, _: BotId) -> Result<bool> {
        Ok(self.enabled.load(Ordering::SeqCst) && !self.paused.load(Ordering::SeqCst))
    }

    async fn proposed(&self, _: BotId, proposal: &str, _: DateTime<Utc>) -> Result<()> {
        self.recent.lock().unwrap().insert(0, proposal.to_owned());
        Ok(())
    }
}

#[async_trait::async_trait]
impl SignalStore for Bots {
    async fn add(&self, owners: &[RoxUserIdStr<'static>], signal: &Signal) -> Result<u64> {
        assert_eq!(owners, [owner()]);
        self.signals.lock().unwrap().push(signal.clone());
        Ok(1)
    }

    async fn waiting(&self, _: BotId) -> Result<Vec<Signal>> {
        Ok(self.signals.lock().unwrap().clone())
    }

    async fn take(&self, _: BotId, until: DateTime<Utc>) -> Result<Vec<Signal>> {
        let mut signals = self.signals.lock().unwrap();
        let (taken, left) = signals.drain(..).partition(|one| one.at <= until);
        *signals = left;
        Ok(taken)
    }

    async fn forget_before(&self, then: DateTime<Utc>) -> Result<()> {
        self.signals.lock().unwrap().retain(|one| one.at >= then);
        Ok(())
    }
}

#[async_trait::async_trait]
impl ProposalWriter for Bots {
    async fn write(
        &self,
        _: &InitiativeBot,
        look: &Look,
        run: &InitiativeRun,
    ) -> Result<Vec<Proposal>> {
        self.looks.lock().unwrap().push(look.clone());
        run.goes_on().await?;
        if let Some(happens) = &*self.between.lock().unwrap() {
            happens(self);
        }
        run.goes_on().await?;
        self.finished.store(true, Ordering::SeqCst);
        Ok(self.proposes.lock().unwrap().clone())
    }
}

#[async_trait::async_trait]
impl BotChats for Bots {
    async fn post(&self, bot: &InitiativeBot, proposals: &[Proposal]) -> Result<String> {
        assert_eq!((bot.bot_id, &bot.owner), (self.bot, &owner()));
        let titles: Vec<_> = proposals.iter().map(|one| one.title.as_str()).collect();
        let text = titles.join("; ");
        self.posted.lock().unwrap().push(text.clone());
        Ok(text)
    }
}

#[async_trait::async_trait]
impl OwnerZones for Bots {
    async fn time_zone(&self, _: &RoxUserIdStr<'static>) -> Option<String> {
        Some(ZONE.to_owned())
    }
}

#[tokio::test]
async fn proposals_arrive_in_the_bots_chat_once_each_working_morning() {
    let bots = bots();
    bots.look(morning()).await;
    assert_eq!(bots.posted(), ["Answer Ada"]);
    assert_eq!(*bots.recent.lock().unwrap(), ["Answer Ada"]);

    bots.look(morning() + chrono::Duration::hours(1)).await;
    assert_eq!(bots.looks(), 1, "once a day");
    bots.look(morning() + chrono::Duration::days(1)).await;
    assert_eq!(bots.looks(), 2);
}

#[tokio::test]
async fn it_looks_only_on_the_owners_working_mornings() {
    let bots = bots();
    for (when, now) in [
        // 07:00 and 12:00 in New York, whatever the hour in UTC.
        ("before the morning", "2026-09-22T11:00:00Z"),
        ("after it", "2026-09-22T16:00:00Z"),
        ("on a Saturday", "2026-09-26T14:00:00Z"),
        ("on a Sunday", "2026-09-27T14:00:00Z"),
    ] {
        bots.look(now.parse().unwrap()).await;
        assert_eq!(bots.looks(), 0, "{when}");
    }
}

#[tokio::test]
async fn nothing_to_propose_posts_nothing() {
    let bots = bots();
    let empty = proposal(ProposalKind::Brief, "  \n");
    for nothing in [Vec::new(), vec![empty]] {
        *bots.proposes.lock().unwrap() = nothing;
        *bots.last_day.lock().unwrap() = None;
        bots.look(morning()).await;
    }
    assert_eq!(bots.looks(), 2);
    assert!(bots.posted().is_empty());
}

#[tokio::test]
async fn only_a_person_turns_it_on() {
    let bots = bots();
    bots.enabled.store(false, Ordering::SeqCst);
    let settings = InitiativeSettings::new(Arc::clone(&bots) as _);
    let turned = InitiativeChange::turned;
    let error = settings
        .set(Requester::Program, &owner(), bots.bot, turned(true))
        .await
        .unwrap_err();
    assert_eq!(error.downcast_ref(), Some(&InitiativeError::OnlyOwner));
    assert!(!settings.get(&owner(), bots.bot).await.unwrap().enabled);
    bots.look(morning()).await;
    assert_eq!(bots.looks(), 0);

    let on = settings
        .set(Requester::Person, &owner(), bots.bot, turned(true))
        .await
        .unwrap();
    assert!(on.enabled);
    // Nor does a program widen what its owner allowed.
    let wider = InitiativeChange {
        weekends: Some(true),
        ..turned(false)
    };
    let error = settings
        .set(Requester::Program, &owner(), bots.bot, wider)
        .await
        .unwrap_err();
    assert_eq!(error.downcast_ref(), Some(&InitiativeError::OnlyOwner));
    // A program may still stop it.
    let off = settings
        .set(Requester::Program, &owner(), bots.bot, turned(false))
        .await
        .unwrap();
    assert!(!off.enabled);

    let unknown = settings
        .set(
            Requester::Person,
            &owner(),
            BotId::new_from_uuid(rox_uuid::Uuid::nil()),
            turned(true),
        )
        .await
        .unwrap_err();
    assert_eq!(unknown.downcast_ref(), Some(&InitiativeError::UnknownBot));
}

#[tokio::test]
async fn at_the_warning_it_stops_and_important_automations_go_on() {
    let bots = bots();
    let important = bots
        .world
        .routine("Digest", bots.bot, RoutinePriority::Important);
    // 80% of the default 50 dollars.
    bots.world.spend(bots.bot, 40 * DOLLAR);
    bots.look(morning()).await;
    assert_eq!(bots.looks(), 0);
    assert_eq!(*bots.last_day.lock().unwrap(), None, "the day isn't taken");

    bots.world.keeper().review(&owner()).await.unwrap();
    assert!(
        !bots
            .world
            .reasons(important)
            .contains(&BlockReason::DailyLimit)
    );
}

#[tokio::test]
async fn one_in_progress_ends_at_its_next_step() {
    // An automation's run in progress goes on past the warning; this doesn't.
    // Another bot's spend, so only the owner's limit can stop this one.
    let to_the_warning: fn(&Bots) = |bots| {
        let other = bots.world.bot();
        bots.world.spend(other, 40 * DOLLAR);
    };
    // The most one run may spend without a cap of the bot's own.
    let its_cap: fn(&Bots) = |bots| bots.world.spend(bots.bot, 5 * DOLLAR);
    let turned_off: fn(&Bots) = |bots| bots.enabled.store(false, Ordering::SeqCst);
    let paused: fn(&Bots) = |bots| bots.paused.store(true, Ordering::SeqCst);
    for (what, happens) in [
        ("the limit's warning", to_the_warning),
        ("its cap", its_cap),
        ("turned off", turned_off),
        ("the bot is paused", paused),
    ] {
        let bots = bots();
        *bots.between.lock().unwrap() = Some(Box::new(happens));
        bots.look(morning()).await;
        assert_eq!(bots.looks(), 1, "{what}");
        assert!(!bots.finished.load(Ordering::SeqCst), "{what}");
        assert!(bots.posted().is_empty(), "{what}");
    }
}

#[tokio::test]
async fn a_limit_that_cannot_be_read_refuses() {
    let bots = bots();
    bots.world.unreadable.store(true, Ordering::SeqCst);
    bots.look(morning()).await;
    assert_eq!(bots.looks(), 0);
}

/// The daily look is over, so only events can start another.
async fn after_the_daily_look() -> Arc<Bots> {
    let bots = bots();
    bots.look(morning()).await;
    assert_eq!(bots.looks(), 1);
    bots
}

fn minutes(count: i64) -> chrono::Duration {
    chrono::Duration::minutes(count)
}

#[tokio::test]
async fn events_are_looked_at_together_once_they_settle() {
    let bots = after_the_daily_look().await;
    let noon = morning() + minutes(180);
    bots.mail("a", noon).await;
    bots.mail("b", noon + minutes(5)).await;
    bots.look(noon + minutes(9)).await;
    assert_eq!(bots.looks(), 1, "more may be coming");
    bots.look(noon + minutes(15)).await;
    assert_eq!(bots.last_events().unwrap(), ["a", "b"]);
    bots.look(noon + minutes(300)).await;
    assert_eq!(bots.looks(), 2, "they are looked at once");
}

#[tokio::test]
async fn what_keeps_coming_does_not_hold_a_look_up_for_ever() {
    let bots = after_the_daily_look().await;
    let noon = morning() + minutes(180);
    for minute in (0..=45).step_by(5) {
        bots.mail("busy", noon + minutes(minute)).await;
    }
    bots.look(noon + minutes(45)).await;
    assert_eq!(bots.looks(), 2);
}

#[tokio::test]
async fn its_owner_rests_between_looks_and_only_a_meeting_shortens_that() {
    let bots = after_the_daily_look().await;
    bots.mail("a", morning() + minutes(5)).await;
    bots.look(morning() + minutes(40)).await;
    assert_eq!(bots.looks(), 1, "two hours of rest");
    let soon = morning() + minutes(40);
    bots.reached("calendar_event_reminder", "call", soon).await;
    bots.look(soon).await;
    assert_eq!(bots.last_events().unwrap(), ["a", "call"]);
    let sooner = soon + minutes(20);
    bots.reached("calendar_event_reminder", "next", sooner)
        .await;
    bots.look(sooner).await;
    assert_eq!(bots.looks(), 2, "half an hour of rest even then");
}

#[tokio::test]
async fn looks_after_events_run_out_for_the_day() {
    let bots = after_the_daily_look().await;
    bots.plan.lock().unwrap().event_looks_a_day = 1;
    for hours in [3, 6] {
        let at = morning() + chrono::Duration::hours(hours);
        bots.mail("a", at).await;
        bots.look(at + minutes(10)).await;
    }
    assert_eq!(bots.looks(), 2);
}

#[tokio::test]
async fn it_writes_only_in_the_hours_and_for_the_reasons_its_owner_chose() {
    // 20:00 in New York.
    let evening = morning() + chrono::Duration::hours(10);
    let bots = after_the_daily_look().await;
    bots.mail("a", evening).await;
    bots.look(evening + minutes(10)).await;
    assert_eq!(bots.looks(), 1, "after its hours");
    bots.plan.lock().unwrap().until_hour = 22;
    bots.look(evening + minutes(10)).await;
    assert_eq!(bots.looks(), 2);

    let without_events = after_the_daily_look().await;
    without_events.plan.lock().unwrap().on_events = false;
    without_events.mail("a", morning() + minutes(180)).await;
    without_events.look(morning() + minutes(200)).await;
    assert_eq!(without_events.looks(), 1);

    let without_schedule = self::bots();
    without_schedule.plan.lock().unwrap().on_schedule = false;
    without_schedule.look(morning()).await;
    assert_eq!(without_schedule.looks(), 0);
    without_schedule.mail("a", morning()).await;
    without_schedule.look(morning() + minutes(10)).await;
    assert_eq!(without_schedule.last_events().unwrap(), ["a"]);
}

#[tokio::test]
async fn the_daily_look_covers_what_came_overnight() {
    let bots = bots();
    bots.mail("a", morning() - chrono::Duration::hours(4)).await;
    bots.look(morning()).await;
    assert_eq!(*bots.looks.lock().unwrap(), [Look::Scheduled]);
    assert!(bots.signals.lock().unwrap().is_empty());
}

#[tokio::test]
async fn what_waited_half_a_day_is_forgotten() {
    let bots = after_the_daily_look().await;
    bots.mail("old", morning() - chrono::Duration::hours(13))
        .await;
    bots.look(morning() + minutes(1)).await;
    assert!(bots.signals.lock().unwrap().is_empty());
}

#[tokio::test]
async fn only_the_kinds_its_owner_chose_are_posted() {
    let bots = bots();
    bots.plan.lock().unwrap().kinds = vec![ProposalKind::Brief];
    *bots.proposes.lock().unwrap() = vec![
        proposal(ProposalKind::Automation, "Weekly report"),
        proposal(ProposalKind::Brief, "The call"),
    ];
    bots.look(morning()).await;
    assert_eq!(bots.posted(), ["The call"]);
}
