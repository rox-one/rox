//! Keeps every bot's looks off on a server that can't serve them privately.

use std::sync::Arc;

use anyhow::Result;
use bot_id::BotId;
use chrono::{DateTime, NaiveDate, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use scheduled_action_core::initiative::settings::InitiativePlan;
use scheduled_action_core::initiative::{Initiative, InitiativeBot, InitiativeStore};

#[cfg(test)]
mod test;

/// A store on which no bot looks around, whoever turned it on and whenever.
///
/// A look reads its owner's mail and chats, so it asks only a provider that may
/// not train on them. Where that one can't be reached none runs: what was
/// turned on before reads as off, and turning it on leaves it off. The rest of
/// the plan is kept.
struct Closed(Arc<dyn InitiativeStore>);

/// `store` when looks can be served `privately`, closed otherwise.
pub(in crate::scheduling) fn open_when(
    privately: bool,
    store: Arc<dyn InitiativeStore>,
) -> Arc<dyn InitiativeStore> {
    if privately {
        return store;
    }
    tracing::warn!("bots' looks are closed: the direct provider can't be reached");
    Arc::new(Closed(store))
}

fn off(initiative: Initiative) -> Initiative {
    Initiative {
        enabled: false,
        unavailable: true,
        ..initiative
    }
}

#[async_trait::async_trait]
impl InitiativeStore for Closed {
    async fn get(&self, owner: &RoxUserIdStr<'static>, bot: BotId) -> Result<Option<Initiative>> {
        Ok(self.0.get(owner, bot).await?.map(off))
    }

    async fn set(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
        enabled: bool,
        plan: &InitiativePlan,
    ) -> Result<Option<Initiative>> {
        if enabled {
            tracing::info!(bot_id = %bot, "looks are closed on this server; the bot's stay off");
        }
        Ok(self.0.set(owner, bot, false, plan).await?.map(off))
    }

    async fn enabled(&self) -> Result<Vec<InitiativeBot>> {
        Ok(Vec::new())
    }

    async fn take_day(&self, _: BotId, _: NaiveDate, _: DateTime<Utc>) -> Result<bool> {
        Ok(false)
    }

    async fn take_event_look(
        &self,
        _: BotId,
        _: NaiveDate,
        _: u8,
        _: DateTime<Utc>,
        _: DateTime<Utc>,
    ) -> Result<bool> {
        Ok(false)
    }

    async fn is_on(&self, _: BotId) -> Result<bool> {
        Ok(false)
    }
}
