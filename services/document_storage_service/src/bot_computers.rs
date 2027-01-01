//! The computers of personal bots, where a host of them is configured.
//!
//! A computer has no way out to the network, so what a bot does on it reaches
//! nobody and needs no approval. Its owner sees its screen live, can take it
//! over, and can turn it off.

use std::sync::Arc;

use async_trait::async_trait;
use bot_id::BotId;
use bots_core::browser_access::{BrowserAccess, ports::OpenBrowsers};
use bots_outbound::{browser_access::PgBrowserAccess, computer_sessions::PgComputerSessions};
use extension_packages::bot_computer::{ComputerHost, E2bComputers, E2bConfig};
use rootcause::Report;
use scheduled_action_outbound::{PgBotSessions, pg_bot_run_ledger::run_admission};
use sqlx::PgPool;

mod charges;
mod service;
#[cfg(test)]
mod test;
mod tools;

pub(crate) use service::BotComputerService;
pub(crate) use tools::ComputerTools;

/// E2B's computers, or `None` without a key. A wrong one leaves bots without
/// computers; the service starts anyway.
pub(crate) fn e2b(api_key: Option<&str>) -> Option<E2bComputers> {
    let Some(api_key) = api_key.filter(|key| !key.trim().is_empty()) else {
        tracing::info!("no BOT_COMPUTER_E2B_API_KEY: bots have no computers");
        return None;
    };
    let Some(config) = E2bConfig::new(api_key) else {
        tracing::error!("bots have no computers: BOT_COMPUTER_E2B_API_KEY is not a key");
        return None;
    };
    E2bComputers::new(config)
        .inspect_err(|error| tracing::error!(%error, "bots have no computers"))
        .ok()
}

/// Give bots the computers of `host`, at `price_per_hour_micros` of their
/// owners' daily limits.
pub(crate) fn connect<Host: ComputerHost>(
    db: &PgPool,
    access: Arc<BrowserAccess<PgBrowserAccess>>,
    host: Host,
    price_per_hour_micros: u32,
) -> Arc<BotComputerService<Host>> {
    Arc::new(BotComputerService {
        host: Arc::new(host),
        db: db.clone(),
        store: PgComputerSessions::new(db.clone()),
        access,
        sessions: PgBotSessions::new(db.clone()),
        limits: run_admission(db.clone()),
        price_per_hour_micros: i64::from(price_per_hour_micros),
    })
}

/// Everything a bot has open, closed when it is paused or deleted.
struct OpenMachines(Vec<Arc<dyn OpenBrowsers>>);

#[async_trait]
impl OpenBrowsers for OpenMachines {
    async fn close_all(&self, bot: BotId) -> Result<(), Report> {
        let mut closed = Ok(());
        // One that can't be closed holds back none of the others.
        for open in &self.0 {
            closed = closed.and(open.close_all(bot).await);
        }
        closed
    }
}

/// `machines` as one; `None` when there are none.
pub(crate) fn open_machines(machines: Vec<Arc<dyn OpenBrowsers>>) -> Option<Arc<dyn OpenBrowsers>> {
    (!machines.is_empty()).then(|| -> Arc<dyn OpenBrowsers> { Arc::new(OpenMachines(machines)) })
}
