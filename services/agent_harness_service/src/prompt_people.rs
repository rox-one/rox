//! The names prompts introduce people by, from the directory triggers use.

use agent_harness_core::ports::PeopleNames;
use agent_trigger_core::context::PeopleDirectory;
use rox_user_id::user_id::RoxUserIdStr;

/// [`PeopleNames`] over a [`PeopleDirectory`].
pub(crate) struct DirectoryNames<People>(pub(crate) People);

impl<People: PeopleDirectory> PeopleNames for DirectoryNames<People> {
    async fn shown_name(&self, user: &RoxUserIdStr<'static>) -> Option<String> {
        self.0
            .people(vec![user.as_ref().to_owned()])
            .await
            .inspect_err(|error| {
                tracing::warn!(error = ?error, "failed to read a prompt's person");
            })
            .ok()?
            .pop()
            .map(|person| person.name)
    }
}
