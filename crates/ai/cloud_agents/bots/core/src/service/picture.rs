//! Which profile pictures a program may give a bot.

#[cfg(test)]
mod test;

use service_urls::{StaticFilePublicUrl, StaticFileServiceUrl};
use url::Url;

use super::*;
use crate::proposals::RequestedChange;

const OUTSIDE_PICTURE_REFUSAL: &str = "The picture has to be a file uploaded to Rox. Upload the image first, then use the address the upload returns.";

/// The path uploaded files are served under.
const FILE_PATH: &str = "/file/";

/// Whether `picture` is a file on one of `file_hosts`, is written out in the
/// address itself, or clears the picture.
fn is_kept_in_rox(picture: &str, file_hosts: &[Url]) -> bool {
    if picture.is_empty() {
        return true;
    }
    // Parsed first, so `..` segments are resolved before the comparison.
    let Ok(picture) = Url::parse(picture) else {
        return false;
    };
    if picture.scheme() == "data" {
        return true;
    }
    file_hosts.iter().any(|host| {
        let files = format!("{}{FILE_PATH}", host.path().trim_end_matches('/'));
        picture.origin() == host.origin()
            && picture.username().is_empty()
            && picture
                .path()
                .strip_prefix(&files)
                .is_some_and(|id| !id.is_empty() && !id.contains('/'))
    })
}

fn file_hosts() -> Result<[Url; 2], BotError> {
    let parse = |host: String| Url::parse(&host).map_err(|err| BotError::Repo(err.into()));
    Ok([
        parse(
            StaticFilePublicUrl::new()
                .map_err(|err| BotError::Repo(anyhow::Error::new(err)))?
                .to_string(),
        )?,
        parse(
            StaticFileServiceUrl::new()
                .map_err(|err| BotError::Repo(anyhow::Error::new(err)))?
                .to_string(),
        )?,
    ])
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
        if is_kept_in_rox(picture, &file_hosts()?) {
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
