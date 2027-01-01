//! Turning a bot's computer on within its owner's daily limit, the bot's steps
//! on it, the owner's turn at it, and turning it off in time.

use std::sync::Arc;
use std::time::Duration;

use anyhow::Context;
use async_trait::async_trait;
use bot_id::BotId;
use bots_core::{
    browser_access::{BrowserAccess, BrowserAccessError, ports::OpenBrowsers},
    browser_screens::ScreenAddress,
    computer_screens::{
        BotComputerScreenMode, BotComputerSession, BotComputerState, ComputerControl,
        ComputerScreenError,
    },
};
use bots_outbound::{
    browser_access::PgBrowserAccess,
    computer_sessions::{NewComputer, OpenComputer, PgComputerSessions},
};
use chrono::{DateTime, TimeDelta, Utc};
use extension_packages::bot_computer::{
    Answer, ComputerError, ComputerHost, ScreenUse, Step, take,
};
use rootcause::Report;
use rox_user_id::user_id::RoxUserIdStr;
use scheduled_action_core::bot_limits::BotLimitKeeper;
use scheduled_action_outbound::PgBotSessions;
use serde_json::Value;
use sqlx::PgPool;
use tokio::time::MissedTickBehavior;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use super::charges::{charge, is_due};
use crate::bot_machines::{WorkingBot, secs_for, working_bot};

/// How often computers that are on are looked after.
const LOOK_AFTER_EVERY: Duration = Duration::from_secs(30);

/// The longest a computer is on.
const LONGEST: TimeDelta = TimeDelta::minutes(55);

/// The longest it is on without its bot doing anything. Its owner's turn
/// doesn't count.
const LONGEST_IDLE: TimeDelta = TimeDelta::minutes(10);

/// How much later than we would its host turns it off, should we be down.
const GRACE: TimeDelta = TimeDelta::minutes(3);

/// The longest it can be on at its host, whatever happens here.
pub(super) const LONGEST_AT_THE_HOST: TimeDelta = TimeDelta::minutes(58);

/// The shortest time worth turning one on for.
const SHORTEST: TimeDelta = TimeDelta::minutes(3);

/// What a bot reads while its owner uses its computer.
const OWNER_HAS_IT: &str = "owner_has_it: your owner is using your computer now. Do whatever \
doesn't need it, then end your turn; go on with it when they write that they are done.";

/// What a bot reads when its owner had it during a step.
const OWNER_HAD_IT: &str = "owner_had_it: your owner used your computer meanwhile, so you don't \
see what came of this. Look at it again with computer-screen.";

/// What a bot reads when it has none.
const IS_OFF: &str = "computer_off: you have no computer on. Turn one on with computer-open.";

/// What a bot's step at its computer came to.
#[derive(Debug, PartialEq)]
pub(super) enum StepEnd {
    /// It was taken; this is the answer.
    Done(Answer),
    /// It was not, for the reason the bot reads.
    Refused(String),
}

fn refused(error: &ComputerError) -> StepEnd {
    StepEnd::Refused(error.to_string())
}

fn stored(error: Report) -> anyhow::Error {
    anyhow::anyhow!("could not store a bot's computer: {error}")
}

/// When `computer` is turned off at the latest: when it was on long enough, or
/// when what was set aside for it is spent.
fn closes_at(computer: &OpenComputer) -> DateTime<Utc> {
    let paid = secs_for(computer.reserved_micros, computer.price_per_hour_micros);
    computer.opened_at + TimeDelta::seconds(paid.min(LONGEST.num_seconds()))
}

/// Whether its bot did nothing at `computer` for too long by `now`.
fn is_idle(computer: &OpenComputer, now: DateTime<Utc>) -> bool {
    computer.taken_at.is_none() && now - computer.last_used_at >= LONGEST_IDLE
}

/// See the module.
pub(crate) struct BotComputerService<Host> {
    pub(super) host: Arc<Host>,
    pub(super) db: PgPool,
    pub(super) store: PgComputerSessions,
    /// Knows a bot's owner, and whether it is paused.
    pub(super) access: Arc<BrowserAccess<PgBrowserAccess>>,
    pub(super) sessions: PgBotSessions,
    pub(super) limits: Arc<BotLimitKeeper>,
    pub(super) price_per_hour_micros: i64,
}

impl<Host: ComputerHost> BotComputerService<Host> {
    /// The personal bot of `user` that `agent_session` runs, if it runs one.
    pub(super) async fn working_bot(
        &self,
        user: &RoxUserIdStr<'static>,
        agent_session: Uuid,
    ) -> anyhow::Result<Option<WorkingBot>> {
        working_bot(&self.sessions, &self.access, user, agent_session).await
    }

    /// Whether `bot` may use a computer now: not while it is paused or deleted.
    pub(super) async fn may_work(&self, bot: BotId) -> anyhow::Result<bool> {
        match self.access.for_new_session(bot).await {
            Ok(_) => Ok(true),
            Err(BrowserAccessError::Paused | BrowserAccessError::NotFound) => Ok(false),
            Err(error) => Err(error).context("could not read whether a bot is paused"),
        }
    }

    /// Take the step `tool` of `working` with `input`.
    #[tracing::instrument(
        name = "bot_computer.step",
        skip_all,
        fields(tool, bot = %working.bot, agent_session = %working.agent_session)
    )]
    pub(super) async fn step(
        &self,
        user: &RoxUserIdStr<'static>,
        working: WorkingBot,
        tool: &str,
        input: &Value,
    ) -> anyhow::Result<StepEnd> {
        if !self.may_work(working.bot).await? {
            return Ok(StepEnd::Refused("bot_paused: you are paused.".to_owned()));
        }
        if tool == "computer-open" {
            return self.open(user, working).await;
        }
        let computer = match self.at_hand(working).await? {
            Ok(computer) => computer,
            // Nothing to turn off is as good as turned off.
            Err(StepEnd::Refused(reason)) if tool == "computer-close" && reason == IS_OFF => {
                return Ok(turned_off());
            }
            Err(refusal) => return Ok(refusal),
        };
        if tool == "computer-close" {
            return Ok(match self.turn_off(&computer).await? {
                Ok(()) => turned_off(),
                Err(error) => refused(&error),
            });
        }
        let step = match Step::of(tool, input) {
            Ok(step) => step,
            Err(error) => return Ok(refused(&error)),
        };
        let Some(turns) = self.store.use_by_bot(computer.id).await.map_err(stored)? else {
            return Ok(StepEnd::Refused(OWNER_HAS_IT.to_owned()));
        };
        let taken = take(self.host.as_ref(), &computer.host_id, &step).await;
        if taken == Err(ComputerError::Gone) {
            self.is_off(computer.id).await?;
            return Ok(refused(&ComputerError::Gone));
        }
        // What the owner did there is theirs, whether or not they still have it.
        let was_the_bots = self.store.was_the_bots(computer.id, turns).await;
        if !was_the_bots.map_err(stored)? {
            let now = self.store.open_of(working.bot).await.map_err(stored)?;
            return Ok(StepEnd::Refused(
                match now.filter(|now| now.id == computer.id) {
                    None => IS_OFF,
                    Some(now) if now.taken_at.is_some() => OWNER_HAS_IT,
                    Some(_) => OWNER_HAD_IT,
                }
                .to_owned(),
            ));
        }
        Ok(match taken {
            Ok(answer) => StepEnd::Done(answer),
            Err(error) => refused(&error),
        })
    }

    /// The computer `working` can use, or why not, for the bot.
    async fn at_hand(&self, working: WorkingBot) -> anyhow::Result<Result<OpenComputer, StepEnd>> {
        let found = self.store.open_of(working.bot).await.map_err(stored)?;
        let Some(computer) = found else {
            return Ok(Err(StepEnd::Refused(IS_OFF.to_owned())));
        };
        if computer.taken_at.is_some() {
            return Ok(Err(StepEnd::Refused(OWNER_HAS_IT.to_owned())));
        }
        if computer.agent_session != working.agent_session {
            return Ok(Err(StepEnd::Refused(in_another_conversation())));
        }
        Ok(Ok(computer))
    }

    /// Turn a computer on once its time is set aside.
    async fn open(
        &self,
        user: &RoxUserIdStr<'static>,
        working: WorkingBot,
    ) -> anyhow::Result<StepEnd> {
        let run = working.run.filter(|_| working.held_to_limit);
        let new = NewComputer {
            bot: working.bot,
            owner: user,
            agent_session: working.agent_session,
            run,
            price_per_hour_micros: self.price_per_hour_micros,
        };
        let mut announced = self.store.announce(new).await.map_err(stored)?;
        if announced.is_none() {
            // The last one may be over, and only not turned off yet.
            let open = self.store.open_of(working.bot).await.map_err(stored)?;
            if let Some(open) = &open {
                self.look_after_one(open).await?;
            }
            announced = self.store.announce(new).await.map_err(stored)?;
            if announced.is_none() {
                return Ok(StepEnd::Refused(match open {
                    Some(open) if open.agent_session != working.agent_session => {
                        in_another_conversation()
                    }
                    Some(_) => "computer_open: your computer is on already. Look at it with \
                                computer-screen."
                        .to_owned(),
                    None => "computer_open: your computer is being turned on already. Look at it \
                             with computer-screen in a moment."
                        .to_owned(),
                }));
            }
        }
        let Some(id) = announced else {
            anyhow::bail!("a computer was neither announced nor open");
        };
        let opened = self.turn_on(id, run.and_then(|run| run.run_id)).await;
        if !matches!(opened, Ok(Ok(_))) {
            self.store.forget_unopened(id).await.map_err(stored)?;
        }
        let host_id = match opened? {
            Ok(host_id) => host_id,
            Err(refusal) => return Ok(refusal),
        };
        // It is on, whether or not it lets itself be looked at yet.
        let look = take(self.host.as_ref(), &host_id, &Step::Screen).await;
        let mut answer = look.unwrap_or_default();
        if !self.store.was_the_bots(id, 0).await.map_err(stored)? {
            answer = Answer::default();
        }
        answer.text = "Your computer is on. Your owner can watch it beside this chat.".to_owned();
        Ok(StepEnd::Done(answer))
    }

    /// Set money aside for the announced computer `id` and turn it on; its
    /// host's id, or why not, for the bot.
    async fn turn_on(
        &self,
        id: Uuid,
        run: Option<Uuid>,
    ) -> anyhow::Result<Result<String, StepEnd>> {
        let hour = self.price_per_hour_micros;
        let reserved = match self.limits.admit_computer(id, run, hour).await {
            Ok(reserved) => reserved,
            Err(error) => return Ok(Err(StepEnd::Refused(format!("limit_reached: {error}")))),
        };
        let paid = TimeDelta::seconds(secs_for(reserved, hour)).min(LONGEST);
        if paid < SHORTEST {
            return Ok(Err(StepEnd::Refused(
                "limit_reached: too little is left of your owner's daily limit for a computer"
                    .to_owned(),
            )));
        }
        let host_id = match self.host.open(id, (paid + GRACE).to_std()?).await {
            Ok(host_id) => host_id,
            Err(error) => return Ok(Err(refused(&error))),
        };
        let recorded = self.store.opened(id, &host_id).await;
        if !matches!(recorded, Ok(true)) {
            // Nobody would pay for it, or turn it off.
            if let Err(error) = self.host.close(&host_id).await {
                tracing::error!(%error, %id, "a computer runs that isn't recorded");
            }
            recorded.map_err(stored)?;
            anyhow::bail!("a computer came on that nothing waited for");
        }
        tracing::info!(computer = %id, secs = paid.num_seconds(), "turned a bot's computer on");
        Ok(Ok(host_id))
    }

    /// Record that computer `id` is off, and charge it.
    async fn is_off(&self, id: Uuid) -> anyhow::Result<()> {
        self.store.closed(id).await.map_err(stored)?;
        // What fails is charged at the next look.
        if let Err(error) = charge(&self.db, id).await {
            tracing::warn!(?error, computer = %id, "a computer's time wasn't recorded yet");
        }
        Ok(())
    }

    async fn turn_off(&self, computer: &OpenComputer) -> anyhow::Result<Result<(), ComputerError>> {
        if let Err(error) = self.host.close(&computer.host_id).await {
            return Ok(Err(error));
        }
        self.is_off(computer.id).await?;
        Ok(Ok(()))
    }

    /// Turn `computer` off if it is time, and charge it otherwise.
    async fn look_after_one(&self, computer: &OpenComputer) -> anyhow::Result<()> {
        let now = Utc::now();
        let over = now >= closes_at(computer);
        let idle = is_idle(computer, now) && {
            // It may have been used since it was read.
            let read = self.store.open_of(computer.bot).await.map_err(stored)?;
            read.is_some_and(|read| read.id == computer.id && is_idle(&read, now))
        };
        if !(idle || over) && self.may_work(computer.bot).await? {
            // One that ended by itself costs nothing more.
            if self.host.check(&computer.host_id).await == Err(ComputerError::Gone) {
                return self.is_off(computer.id).await;
            }
            if is_due(computer, now) {
                charge(&self.db, computer.id).await?;
            }
            return Ok(());
        }
        match self.turn_off(computer).await? {
            Ok(()) => Ok(()),
            // Its host turned it off by now.
            Err(error) if now >= closes_at(computer) + GRACE => {
                tracing::warn!(%error, computer = %computer.id, "a computer ended at its host");
                self.is_off(computer.id).await
            }
            Err(error) => Err(error).context("could not turn a computer off"),
        }
    }

    /// Look after every computer once. One that fails holds back none of the
    /// others.
    pub(super) async fn look_after_all(&self) -> anyhow::Result<()> {
        for computer in self.store.all_open().await.map_err(stored)? {
            if let Err(error) = self.look_after_one(&computer).await {
                tracing::warn!(?error, computer = %computer.id, "could not look after a computer");
            }
        }
        for id in self.store.unpaid().await.map_err(stored)? {
            if let Err(error) = charge(&self.db, id).await {
                tracing::warn!(?error, computer = %id, "could not charge a computer");
            }
        }
        self.store.sweep(Utc::now()).await.map_err(stored)
    }

    #[tracing::instrument(name = "bot_computer.look_after", skip_all)]
    async fn look_after_round(&self) {
        if let Err(error) = self.look_after_all().await {
            tracing::warn!(?error, "looking after bots' computers failed");
        }
    }

    /// Look after the computers until the service shuts down. Several instances
    /// may do it at once.
    pub(crate) async fn look_after(self: Arc<Self>, cancellation: CancellationToken) {
        let mut interval = tokio::time::interval(LOOK_AFTER_EVERY);
        interval.set_missed_tick_behavior(MissedTickBehavior::Skip);
        loop {
            tokio::select! {
                biased;
                () = cancellation.cancelled() => return,
                _ = interval.tick() => {}
            }
            self.look_after_round().await;
        }
    }

    /// Computer `id` of `bot`, which has to be on.
    async fn of_owner(&self, bot: BotId, id: Uuid) -> Result<OpenComputer, ComputerScreenError> {
        let open = self.store.open_of(bot).await;
        if let Some(open) = open.map_err(ComputerScreenError::Internal)?
            && open.id == id
        {
            return Ok(open);
        }
        let known = self.store.exists(bot, id).await;
        Err(if known.map_err(ComputerScreenError::Internal)? {
            ComputerScreenError::Closed
        } else {
            ComputerScreenError::NotFound
        })
    }

    /// The host's refusal, as the owner's app is told.
    async fn screen_error(&self, id: Uuid, error: ComputerError) -> ComputerScreenError {
        match error {
            ComputerError::Gone => match self.is_off(id).await {
                Ok(()) => ComputerScreenError::Closed,
                Err(error) => internal(&error),
            },
            ComputerError::Busy
            | ComputerError::Unavailable
            | ComputerError::Failed(_)
            | ComputerError::Invalid(_) => ComputerScreenError::Unavailable,
        }
    }
}

/// Whether the owner has `computer`, and isn't giving it back.
fn is_controlled(computer: &OpenComputer) -> bool {
    computer.taken_at.is_some() && !computer.handing_back
}

fn internal(error: &anyhow::Error) -> ComputerScreenError {
    ComputerScreenError::Internal(rootcause::report!("{error:#}").into_dynamic())
}

fn turned_off() -> StepEnd {
    StepEnd::Done(Answer {
        text: "Your computer is off.".to_owned(),
        ..Answer::default()
    })
}

fn in_another_conversation() -> String {
    "computer_busy: you use your computer in another conversation or run now. Go on without it; \
     it is free when that one turns it off, or after ten idle minutes."
        .to_owned()
}

#[async_trait]
impl<Host: ComputerHost> OpenBrowsers for BotComputerService<Host> {
    async fn close_all(&self, bot: BotId) -> Result<(), Report> {
        let Some(computer) = self.store.open_of(bot).await? else {
            return Ok(());
        };
        let off = self.turn_off(&computer).await;
        let off = off.map_err(|error| rootcause::report!("{error:#}").into_dynamic())?;
        if let Err(error) = off {
            // Looking after it turns a stopped bot's computer off. Nothing
            // else, such as deleting the bot's logins, waits for its host.
            tracing::warn!(%error, computer = %computer.id, "a stopped bot's computer is still on");
        }
        Ok(())
    }
}

#[async_trait]
impl<Host: ComputerHost> ComputerControl for BotComputerService<Host> {
    async fn current(&self, bot: BotId) -> Result<Option<BotComputerSession>, ComputerScreenError> {
        let open = self.store.open_of(bot).await;
        let open = open.map_err(ComputerScreenError::Internal)?;
        // One whose time is over is about to be turned off.
        let open = open.filter(|computer| closes_at(computer) > Utc::now());
        Ok(open.map(|computer| BotComputerSession {
            id: computer.id,
            opened_at: computer.opened_at,
            closes_at: closes_at(&computer),
            state: match computer.taken_at {
                Some(_) => BotComputerState::Taken,
                None => BotComputerState::Working,
            },
        }))
    }

    async fn screen(
        &self,
        bot: BotId,
        computer: Uuid,
        mode: BotComputerScreenMode,
    ) -> Result<ScreenAddress, ComputerScreenError> {
        let open = self.of_owner(bot, computer).await?;
        let for_use = match mode {
            BotComputerScreenMode::View => ScreenUse::View,
            BotComputerScreenMode::Control if !is_controlled(&open) => {
                return Err(ComputerScreenError::NotTaken);
            }
            BotComputerScreenMode::Control => ScreenUse::Control,
        };
        let link = match self.host.screen(&open.host_id, for_use).await {
            Ok(link) => link,
            Err(error) => return Err(self.screen_error(computer, error).await),
        };
        // A link made while it was given back would outlive that.
        if for_use == ScreenUse::Control && !is_controlled(&self.of_owner(bot, computer).await?) {
            return Err(ComputerScreenError::NotTaken);
        }
        Ok(ScreenAddress::new(link))
    }

    async fn take_over(&self, bot: BotId, computer: Uuid) -> Result<(), ComputerScreenError> {
        let open = self.of_owner(bot, computer).await?;
        let taken = self.store.take(open.id).await;
        if taken.map_err(ComputerScreenError::Internal)? {
            Ok(())
        } else {
            Err(ComputerScreenError::Closed)
        }
    }

    async fn hand_back(&self, bot: BotId, computer: Uuid) -> Result<(), ComputerScreenError> {
        let open = self.of_owner(bot, computer).await?;
        let started = self.store.start_giving_back(open.id).await;
        if !started.map_err(ComputerScreenError::Internal)? {
            return Err(ComputerScreenError::NotTaken);
        }
        // First, so that nobody has the mouse while the bot works.
        if let Err(error) = self.host.end_screens(&open.host_id).await {
            let kept = self.store.take(open.id).await;
            kept.map_err(ComputerScreenError::Internal)?;
            return Err(self.screen_error(computer, error).await);
        }
        let given = self.store.give_back(open.id).await;
        given.map(drop).map_err(ComputerScreenError::Internal)
    }

    async fn close(&self, bot: BotId, computer: Uuid) -> Result<(), ComputerScreenError> {
        let open = match self.of_owner(bot, computer).await {
            Ok(open) => open,
            Err(ComputerScreenError::Closed) => return Ok(()),
            Err(error) => return Err(error),
        };
        match self.turn_off(&open).await {
            Ok(Ok(())) => Ok(()),
            Ok(Err(error)) => Err(self.screen_error(computer, error).await),
            Err(error) => Err(internal(&error)),
        }
    }
}
