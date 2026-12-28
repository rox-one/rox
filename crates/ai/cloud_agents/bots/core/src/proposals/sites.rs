//! Asking the owner of a bot to let its browser visit a site.

use super::{BotProposal, BotProposalRepo, NewProposal, PROPOSAL_LIFETIME, ProposedChange};
use crate::{
    action_modes::models::Caller,
    browser_access::{BrowserAccess, BrowserAccessError, models::Site, ports::BrowserAccessRepo},
    ports::BotError,
};
use bot_id::BotId;
use chrono::Utc;
use rox_user_id::user_id::RoxUserIdStr;
use uuid::Uuid;

/// How many sites of one bot may wait for its owner. A page can talk a bot
/// into opening others, and must not fill its owner's chat with them.
pub const MAX_WAITING_SITES: usize = 5;

/// Letting a bot's browser visit a site once its owner approved it.
#[async_trait::async_trait]
pub trait BotSiteChanges: Send + Sync + 'static {
    /// Put the site on the bot's list, as its owner in person. Safe to repeat.
    async fn allow_site(
        &self,
        user: &RoxUserIdStr<'static>,
        bot_id: BotId,
        site: &Site,
    ) -> Result<(), BotError>;
}

#[async_trait::async_trait]
impl<Repo: BrowserAccessRepo> BotSiteChanges for BrowserAccess<Repo> {
    async fn allow_site(
        &self,
        user: &RoxUserIdStr<'static>,
        bot_id: BotId,
        site: &Site,
    ) -> Result<(), BotError> {
        let owner = Caller {
            user: user.clone(),
            // Only the owner in person applies a proposal.
            is_program: false,
        };
        match self.add_site(&owner, bot_id, site.as_str()).await {
            Ok(_) => Ok(()),
            Err(BrowserAccessError::NotFound) => {
                Err(BotError::NotFound("bot not found".to_owned()))
            }
            Err(BrowserAccessError::Internal(report)) => Err(BotError::Repo(anyhow::anyhow!(
                "failed to allow a site: {report}"
            ))),
            Err(refused) => Err(BotError::BadRequest(refused.to_string())),
        }
    }
}

/// Stands in where bots' sites are not connected: none can be allowed.
pub struct SiteChangesUnavailable;

#[async_trait::async_trait]
impl BotSiteChanges for SiteChangesUnavailable {
    async fn allow_site(
        &self,
        _: &RoxUserIdStr<'static>,
        _: BotId,
        _: &Site,
    ) -> Result<(), BotError> {
        Err(BotError::Unavailable(
            "sites cannot be allowed through a proposal here".to_owned(),
        ))
    }
}

/// A bot that wants to open a site its owner has not allowed.
#[derive(Clone, Copy, Debug)]
pub struct SiteAsk<'a> {
    /// The bot's owner.
    pub owner: &'a RoxUserIdStr<'static>,
    /// The bot.
    pub bot: BotId,
    /// The conversation to tell the answer; none for a routine's run.
    pub agent_session: Option<Uuid>,
    /// The site.
    pub site: &'a Site,
}

/// Put `ask` in the bot's chat for its owner to answer; `None` when too many
/// others wait there. Asking again for a site that waits keeps one card.
pub async fn ask_for_site<Repo: BotProposalRepo>(
    proposals: &Repo,
    ask: SiteAsk<'_>,
) -> Result<Option<BotProposal>, anyhow::Error> {
    let change = ProposedChange::AllowSite {
        site: ask.site.clone(),
    };
    let waiting = proposals
        .pending_proposals(ask.owner, Some(ask.bot))
        .await?;
    let others = waiting
        .iter()
        .filter(|proposal| {
            matches!(proposal.change, ProposedChange::AllowSite { .. }) && proposal.change != change
        })
        .count();
    if others >= MAX_WAITING_SITES {
        return Ok(None);
    }
    proposals
        .save_proposal(NewProposal {
            user_id: ask.owner.clone(),
            bot_id: Some(ask.bot),
            proposed_by: Some(ask.bot),
            change,
            previous: None,
            subject: Some(ask.site.as_str().to_owned()),
            object_version: None,
            expires_at: Utc::now() + PROPOSAL_LIFETIME,
            agent_session: ask.agent_session,
        })
        .await
        .map(Some)
}
