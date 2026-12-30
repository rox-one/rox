//! Which profile pictures a program may give a bot.

#[cfg(test)]
mod test;

use service_urls::{StaticFileHosts, Url};

use super::*;
use crate::proposals::RequestedChange;

const OUTSIDE_PICTURE_REFUSAL: &str = "The picture has to be a file uploaded to Rox. Upload the image first, then use the address the upload returns.";

/// Whether `picture` is a file uploaded to Rox, is written out in the address
/// itself, or clears the picture.
fn is_kept_in_rox(picture: &str, uploads: &StaticFileHosts) -> bool {
    picture.is_empty()
        || Url::parse(picture)
            .is_ok_and(|address| address.scheme() == "data" || uploads.serve(&address))
}

/// The bot `change` is about, if it exists yet, and the picture it asks for.
fn requested_picture<'a>(change: &RequestedChange<'a>) -> Option<(Option<BotId>, &'a str)> {
    let (bot_id, picture) = match *change {
        RequestedChange::Replace(id, request) => (Some(id), &request.avatar_url),
        RequestedChange::Profile(id, patch) => (Some(id), &patch.avatar_url),
        RequestedChange::CreateAgent(request) => (None, &request.avatar_url),
        RequestedChange::CreateBot(request) => (None, &request.avatar_url),
        RequestedChange::Configure(..)
        | RequestedChange::JoinChannel(..)
        | RequestedChange::Delete(_) => return None,
    };
    Some((bot_id, picture.as_deref()?))
}

impl<R, B, T, C> BotServiceImpl<R, B, T, C>
where
    R: BotRepo,
    B: RoxEventBroker,
    T: HarnessTeamAgents,
    C: McpAppCatalog,
{
    /// Refuse a program's change that gives a bot a picture kept outside Rox.
    /// One the bot already has stays, since a replacement repeats it.
    pub(super) async fn check_programs_picture(
        &self,
        user: &RoxUserIdStr<'static>,
        change: &RequestedChange<'_>,
    ) -> Result<(), BotError> {
        let Some((bot_id, picture)) = requested_picture(change) else {
            return Ok(());
        };
        let uploads =
            StaticFileHosts::for_environment().map_err(|err| BotError::Repo(err.into()))?;
        if is_kept_in_rox(picture, &uploads) {
            return Ok(());
        }
        if let Some(bot_id) = bot_id {
            let bot = self.ensure_manageable(user.clone(), bot_id).await?;
            if bot.avatar_url.as_deref() == Some(picture) {
                return Ok(());
            }
        }
        Err(BotError::BadRequest(OUTSIDE_PICTURE_REFUSAL.to_owned()))
    }
}
