//! Apps whose accounts Rox connects and syncs itself: their data is the
//! user's own Rox data and never comes through the app catalog.
//!
//! The catalog knows nothing of those accounts, so without this an agent that
//! looks Gmail up reads "not connected" about mail Rox already holds.

use crate::discovery::search_key;
use schemars::JsonSchema;
use serde::Serialize;

#[cfg(test)]
mod test;

/// How to reach the mail Rox syncs.
const MAIL: &str = "Rox syncs this mail itself, whatever the app catalog says. Read it with \
`macro.email` in ExecuteCode, or with ListInboxes, ListEntities and ReadThread where you have \
them. Only an empty list of inboxes means that no mailbox is connected: then ask the user to add \
one in Settings → Email.";

/// How to reach the calendars Rox syncs.
const CALENDAR: &str = "Rox syncs these calendars itself, whatever the app catalog says. Read \
them with `macro.calendar` in ExecuteCode, or with ListCalendars and ListCalendarEvents where you \
have them. Only an empty list of calendars means that none is connected: then ask the user to \
connect the account in Settings → Email.";

/// An app Rox serves itself.
struct Native {
    /// Its catalog slug.
    slug: &'static str,
    /// Its display name.
    name: &'static str,
    /// What else people and agents call it.
    aliases: &'static [&'static str],
    /// How to reach its data in Rox.
    use_instead: &'static str,
}

const NATIVE: [Native; 4] = [
    Native {
        slug: "gmail",
        name: "Gmail",
        aliases: &["google_mail", "email", "mail"],
        use_instead: MAIL,
    },
    Native {
        slug: "microsoft_outlook",
        name: "Outlook",
        aliases: &["outlook_mail", "microsoft_mail", "email", "mail"],
        use_instead: MAIL,
    },
    Native {
        slug: "google_calendar",
        name: "Google Calendar",
        aliases: &["calendar"],
        use_instead: CALENDAR,
    },
    Native {
        slug: "microsoft_outlook_calendar",
        name: "Outlook Calendar",
        aliases: &["microsoft_calendar", "calendar"],
        use_instead: CALENDAR,
    },
];

/// An app Rox serves itself, and how to use it there.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, JsonSchema, utoipa::ToSchema)]
pub struct BuiltInApp {
    /// The app's slug.
    pub app_slug: String,
    /// The app's name.
    pub name: String,
    /// How to reach its data in Rox. Do this instead of connecting the app.
    pub use_instead: String,
}

impl From<&Native> for BuiltInApp {
    fn from(native: &Native) -> Self {
        Self {
            app_slug: native.slug.to_owned(),
            name: native.name.to_owned(),
            use_instead: native.use_instead.to_owned(),
        }
    }
}

/// The app with the catalog slug `slug`, when Rox serves it itself.
pub fn by_slug(slug: &str) -> Option<BuiltInApp> {
    NATIVE
        .iter()
        .find(|native| native.slug == slug)
        .map(BuiltInApp::from)
}

/// The apps Rox serves itself that a search for `query` means: those it is a
/// name of, else those it names among other words ("Gmail inbox"). "Google"
/// alone and "Google Drive" name none of them.
pub fn matching(query: &str) -> Vec<BuiltInApp> {
    let query = search_key(query);
    let named: Vec<BuiltInApp> = NATIVE
        .iter()
        .filter(|native| {
            [native.slug, native.name]
                .iter()
                .chain(native.aliases)
                .any(|name| search_key(name) == query)
        })
        .map(BuiltInApp::from)
        .collect();
    if !named.is_empty() {
        return named;
    }
    // The aliases are common words, which other apps' names hold too
    // ("Mailchimp"), so only the apps' own names count inside a query.
    NATIVE
        .iter()
        .filter(|native| query.contains(&search_key(native.name)))
        .map(BuiltInApp::from)
        .collect()
}
