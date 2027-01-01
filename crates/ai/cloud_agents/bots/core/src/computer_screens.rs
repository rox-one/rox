//! The computer a personal bot has open, as its owner sees and controls it.
//!
//! A program may see that it is open and close it. Its screen, and taking it
//! over and handing it back, are for the owner in person: whoever has the
//! screen's link sees everything on it.

use crate::{
    action_modes::models::Caller,
    browser_access::{BrowserAccess, BrowserAccessError, ports::BrowserAccessRepo},
    browser_screens::ScreenAddress,
};
use async_trait::async_trait;
use bot_id::BotId;
use chrono::{DateTime, Utc};
use rootcause::Report;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use thiserror::Error;
use utoipa::ToSchema;
use uuid::Uuid;

/// Whether a bot can have a computer, and the one it has open.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BotComputer {
    /// Whether bots here can have computers at all.
    pub available: bool,
    /// The one it has open.
    pub session: Option<BotComputerSession>,
}

/// An open computer of a bot.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BotComputerSession {
    /// Its id.
    pub id: Uuid,
    /// When it was turned on.
    pub opened_at: DateTime<Utc>,
    /// When it is turned off at the latest. Everything on it goes with it.
    pub closes_at: DateTime<Utc>,
    /// Whose turn it is.
    pub state: BotComputerState,
}

/// Whose turn it is at a bot's computer.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum BotComputerState {
    /// The bot's.
    Working,
    /// The owner's.
    Taken,
}

/// Whether the owner only looks at the screen or also uses it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum BotComputerScreenMode {
    /// Only look.
    View,
    /// Use the mouse and keyboard; they have to take over first.
    Control,
}

/// Why something wasn't done with a bot's computer.
#[derive(Debug, Error)]
pub enum ComputerScreenError {
    /// Not the owner, or not in person.
    #[error(transparent)]
    Access(#[from] BrowserAccessError),
    /// The bot has no such computer.
    #[error("not found")]
    NotFound,
    /// It was turned off.
    #[error("This computer is turned off.")]
    Closed,
    /// Somebody has to take it over first.
    #[error("Take control of the computer first.")]
    NotTaken,
    /// The host of the computers doesn't answer.
    #[error("The computer can't be reached now. Try again.")]
    Unavailable,
    /// Storage failed.
    #[error("internal error")]
    Internal(Report),
}

type Result<T> = std::result::Result<T, ComputerScreenError>;

/// The computers themselves. It checks no caller. Object-safe: services hold
/// it erased.
#[async_trait]
pub trait ComputerControl: Send + Sync + 'static {
    /// The computer `bot` has open.
    async fn current(&self, bot: BotId) -> Result<Option<BotComputerSession>>;

    /// Make a link to the screen of a computer of `bot`.
    async fn screen(
        &self,
        bot: BotId,
        computer: Uuid,
        mode: BotComputerScreenMode,
    ) -> Result<ScreenAddress>;

    /// The owner takes over; the bot's steps are refused until they are done.
    /// Safe to repeat.
    async fn take_over(&self, bot: BotId, computer: Uuid) -> Result<()>;

    /// The owner gives the computer back. Every link made before stops working.
    async fn hand_back(&self, bot: BotId, computer: Uuid) -> Result<()>;

    /// Turn it off. Safe to repeat.
    async fn close(&self, bot: BotId, computer: Uuid) -> Result<()>;
}

/// The owner's way to their bots' computers.
pub struct ComputerScreens<Repo> {
    access: Arc<BrowserAccess<Repo>>,
    /// `None` where no host of computers is configured.
    control: Option<Arc<dyn ComputerControl>>,
}

impl<Repo: BrowserAccessRepo> ComputerScreens<Repo> {
    /// The computers behind `control`, for the owners `access` knows.
    pub fn new(
        access: Arc<BrowserAccess<Repo>>,
        control: Option<Arc<dyn ComputerControl>>,
    ) -> Self {
        Self { access, control }
    }

    /// Whether the bot can have a computer, and the one it has open.
    pub async fn computer(&self, caller: &Caller, bot: BotId) -> Result<BotComputer> {
        self.access.admit(caller, bot, false).await?;
        let session = match &self.control {
            Some(control) => control.current(bot).await?,
            None => None,
        };
        Ok(BotComputer {
            available: self.control.is_some(),
            session,
        })
    }

    /// Make a link to a computer's screen, for the owner in person.
    pub async fn screen(
        &self,
        caller: &Caller,
        bot: BotId,
        computer: Uuid,
        mode: BotComputerScreenMode,
    ) -> Result<ScreenAddress> {
        self.control(caller, bot, true)
            .await?
            .screen(bot, computer, mode)
            .await
    }

    /// The owner in person takes a computer over.
    pub async fn take_over(&self, caller: &Caller, bot: BotId, computer: Uuid) -> Result<()> {
        self.control(caller, bot, true)
            .await?
            .take_over(bot, computer)
            .await
    }

    /// The owner in person gives a computer back.
    pub async fn hand_back(&self, caller: &Caller, bot: BotId, computer: Uuid) -> Result<()> {
        self.control(caller, bot, true)
            .await?
            .hand_back(bot, computer)
            .await
    }

    /// Turn a computer off. A program may do this.
    pub async fn close(&self, caller: &Caller, bot: BotId, computer: Uuid) -> Result<()> {
        self.control(caller, bot, false)
            .await?
            .close(bot, computer)
            .await
    }

    async fn control(
        &self,
        caller: &Caller,
        bot: BotId,
        in_person: bool,
    ) -> Result<&dyn ComputerControl> {
        self.access.admit(caller, bot, in_person).await?;
        self.control.as_deref().ok_or(ComputerScreenError::NotFound)
    }
}
