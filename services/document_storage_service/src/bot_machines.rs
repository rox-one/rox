//! What the browsers and the computers of personal bots have in common: whose
//! bot is at work, its tools beside those of extensions, and recording time.

use ai_usage_core::{
    AiFeature, BotSessions as _, CompletionUsage, ModelPricing, Price, RoutineUsage, Usage,
    UsageAmount,
};
use ai_usage_outbound::PgUsageRepo;
use anyhow::Context;
use bot_id::BotId;
use bots_core::{
    action_modes::models::Caller,
    browser_access::{BrowserAccess, BrowserAccessError},
};
use bots_outbound::browser_access::PgBrowserAccess;
use rox_user_id::user_id::RoxUserIdStr;
use scheduled_action_outbound::PgBotSessions;
use sqlx::PgConnection;
use uuid::Uuid;

mod tools;

pub(crate) use tools::{BotTools, WithBotTools};

/// One credit is one micro-dollar, so an amount says its cost by itself.
const DOLLARS_PER_CREDIT: f32 = 0.000_001;

const SECS_PER_HOUR: i64 = 3_600;

/// A bot at work in an agent session.
#[derive(Clone, Copy, Debug)]
pub(crate) struct WorkingBot {
    pub(crate) bot: BotId,
    pub(crate) agent_session: Uuid,
    /// The run it carries out; `None` in a conversation.
    pub(crate) run: Option<RoutineUsage>,
    /// Whether the owner's daily limit admitted that run.
    pub(crate) held_to_limit: bool,
}

/// The personal bot of `user` that `agent_session` runs, if it runs one.
pub(crate) async fn working_bot(
    sessions: &PgBotSessions,
    access: &BrowserAccess<PgBrowserAccess>,
    user: &RoxUserIdStr<'static>,
    agent_session: Uuid,
) -> anyhow::Result<Option<WorkingBot>> {
    let Some(session) = sessions.find(agent_session).await? else {
        return Ok(None);
    };
    let bot = BotId::new_from_uuid(session.bot_id);
    let program = Caller {
        user: user.clone(),
        is_program: true,
    };
    match access.admit(&program, bot, false).await {
        Ok(()) => Ok(Some(WorkingBot {
            bot,
            agent_session,
            run: session.running,
            held_to_limit: session.held_to_limit,
        })),
        Err(BrowserAccessError::NotFound) => Ok(None),
        Err(error) => Err(error).context("could not read whose bot is at work"),
    }
}

/// What `secs` cost, rounded up to a whole micro-dollar.
pub(crate) fn cost_micros(secs: i64, price_per_hour_micros: i64) -> i64 {
    let cost = i128::from(secs) * i128::from(price_per_hour_micros);
    let hour = i128::from(SECS_PER_HOUR);
    i64::try_from((cost + hour - 1) / hour).unwrap_or(i64::MAX)
}

/// How many whole seconds `micros` buy.
pub(crate) fn secs_for(micros: i64, price_per_hour_micros: i64) -> i64 {
    let secs = i128::from(micros.max(0)) * i128::from(SECS_PER_HOUR);
    i64::try_from(secs / i128::from(price_per_hour_micros.max(1))).unwrap_or(i64::MAX)
}

/// Time of a machine a bot used.
pub(crate) struct MachineTime {
    /// The kind of machine, as usage names it.
    pub(crate) model: &'static str,
    /// Who pays.
    pub(crate) owner: RoxUserIdStr<'static>,
    pub(crate) bot: BotId,
    pub(crate) agent_session: Uuid,
    pub(crate) routine: Option<RoutineUsage>,
    pub(crate) micros: u64,
}

/// Record `time` as the bot's background work. In the transaction that notes
/// how much of the machine is charged, no second is charged twice or lost.
pub(crate) async fn record_time(tx: &mut PgConnection, time: MachineTime) -> anyhow::Result<()> {
    let amount = UsageAmount::ProviderCredits {
        credits: time.micros,
    };
    let pricing = ModelPricing::ProviderCredits {
        per_credit: DOLLARS_PER_CREDIT,
    };
    let usage = CompletionUsage {
        feature: AiFeature::BotBackground,
        user: time.owner,
        entity: None,
        agent_api_key_id: None,
        agent_session_id: Some(time.agent_session),
        agent_user_id: None,
        bot_id: Some(time.bot.as_uuid()),
        routine: time.routine,
        sponsorship_hold_id: None,
        cost: Usage {
            amount,
            model: time.model.to_owned(),
            price: Price::compute(pricing, amount),
            created_at: chrono::Utc::now(),
        },
    };
    // The daily limit pays for it, so it counts toward no allowance.
    PgUsageRepo::insert_usage_in(tx, &usage, false)
        .await
        .context("could not record a machine's time")?;
    Ok(())
}
