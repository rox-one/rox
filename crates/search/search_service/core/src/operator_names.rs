//! Resolves the names typed into search operators to what the caller can
//! search: `tag:` to their tag options, `inbox:` to the inboxes they read,
//! `in:#` to the channels they are in, and a person's name after `from:`,
//! `assignee:` or `author:` to the people it names in their directory, and
//! `me` as an event's organizer to the organizers of the events the caller
//! made: their own inboxes' addresses, and the Google group calendars those
//! can write, whose events are theirs when they created them.
//! Each read runs only when a search typed a name it resolves.

use std::collections::HashMap;
use std::future::Future;

use rootcause::Report;
use rox_user_id::{
    lowercased::Lowercase,
    user_id::{RoxUserId, RoxUserIdStr},
};
use uuid::Uuid;

use crate::email_search::TagOption;

#[cfg(test)]
mod test;

/// Most channels one `in:#` name reaches; a name is rarely shared at all.
pub(crate) const MAX_CHANNELS_NAMED: usize = 20;

/// Most people one name reaches, best named first, as channel names are capped.
pub(crate) const MAX_PEOPLE_NAMED: usize = 20;

/// The people a typed name names in a viewer's directory, by the rule the
/// contact search's "named by" uses: their whole name, or for one word their
/// first name, equals it, or each typed word starts a word of their name.
/// The app that mounts search provides it, as it composes the directory.
// Object-safe so `SearchHandlerState` can hold it without a type parameter.
#[async_trait::async_trait]
pub trait SearchPeopleNames: Send + Sync + 'static {
    /// The lowercased user ids of at most `limit` people `name` names for
    /// `viewer`, exact names first. Text that names nobody (an address, a
    /// user id, no letter or digit) returns none.
    async fn people_named(
        &self,
        viewer: RoxUserIdStr<'_>,
        name: &str,
        limit: usize,
    ) -> Result<Vec<String>, Report>;
}

/// An inbox the caller reads, with its address.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InboxAddress {
    pub link_id: Uuid,
    pub address: String,
}

/// The organizers of the events the caller made.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct OwnOrganizers {
    /// The address of each of the caller's own inboxes.
    pub addresses: Vec<String>,
    /// The Google group calendars those inboxes can write. Google names one
    /// as the organizer of every event made on it, whoever made it, so such
    /// an event is the caller's only when one of `addresses` created it.
    pub group_calendars: Vec<String>,
}

/// The reads behind [`OperatorNamesService`].
pub trait OperatorNameSource: Send + Sync {
    /// The tag options the caller can see.
    fn tag_options(
        &self,
        user: &RoxUserId<Lowercase<'_>>,
    ) -> impl Future<Output = Result<Vec<TagOption>, Report>> + Send;

    /// The inboxes the caller reads: their own and those delegated to them.
    fn inboxes(
        &self,
        user: &RoxUserId<Lowercase<'_>>,
    ) -> impl Future<Output = Result<Vec<InboxAddress>, Report>> + Send;

    /// The organizers of the events the caller made: the address of each of
    /// their own inboxes and the Google group calendars those inboxes can
    /// write. A calendar whose id is a person's address is never theirs, and
    /// delegated inboxes are someone else's.
    fn own_organizers(
        &self,
        user: &RoxUserId<Lowercase<'_>>,
    ) -> impl Future<Output = Result<OwnOrganizers, Report>> + Send;

    /// At most `limit` channels the caller is in, other than DMs, whose name
    /// is `name` ignoring case.
    fn channels_named(
        &self,
        user: &RoxUserId<Lowercase<'_>>,
        name: &str,
        limit: usize,
    ) -> impl Future<Output = Result<Vec<Uuid>, Report>> + Send;

    /// The lowercased user ids of at most `limit` people `name` names in
    /// the caller's directory ([`SearchPeopleNames`]).
    fn people_named(
        &self,
        user: &RoxUserId<Lowercase<'_>>,
        name: &str,
        limit: usize,
    ) -> impl Future<Output = Result<Vec<String>, Report>> + Send;

    /// Lowercased `(address, user id)` pairs of the accounts that sign in
    /// with `addresses`, which are lowercased.
    fn accounts_by_address(
        &self,
        addresses: &[String],
    ) -> impl Future<Output = Result<Vec<(String, String)>, Report>> + Send;

    /// Lowercased `(user id, address)` pairs of the accounts among
    /// `user_ids`.
    fn addresses_of(
        &self,
        user_ids: &[String],
    ) -> impl Future<Output = Result<Vec<(String, String)>, Report>> + Send;
}

/// The accounts that sign in with the addresses a search typed, lowercased.
/// An address nobody signs in with is absent.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct AddressAccounts(HashMap<String, String>);

impl AddressAccounts {
    /// Accounts by address, from `(address, user id)` pairs.
    pub fn new(accounts: impl IntoIterator<Item = (String, String)>) -> Self {
        Self(accounts.into_iter().collect())
    }

    /// The user id of the account that signs in with `address`.
    pub fn user_id(&self, address: &str) -> Option<&str> {
        self.0.get(address).map(String::as_str)
    }
}

/// The names a search's operators typed.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct TypedNames {
    pub tags: Vec<String>,
    pub inboxes: Vec<String>,
    pub channels: Vec<String>,
    pub people: Vec<String>,
    /// `me` named an event's organizer: one of the caller's own inboxes, or a
    /// group calendar one can write for the events the caller made there.
    pub own_organizers: bool,
}

impl TypedNames {
    pub fn is_empty(&self) -> bool {
        self.tags.is_empty()
            && self.inboxes.is_empty()
            && self.channels.is_empty()
            && self.people.is_empty()
            && !self.own_organizers
    }
}

/// What each typed name reaches for the caller. A name that reaches nothing
/// has no ids.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct NamedIds {
    tags: Vec<(String, Vec<Uuid>)>,
    inboxes: Vec<(String, Vec<Uuid>)>,
    channels: Vec<(String, Vec<Uuid>)>,
    people: Vec<(String, Vec<String>)>,
    /// The address each of `people` signs in with, by user id.
    people_addresses: HashMap<String, String>,
    own_organizers: OwnOrganizers,
}

fn ids_named<'a, T>(named: &'a [(String, Vec<T>)], name: &str) -> &'a [T] {
    let name = name.to_lowercase();
    named
        .iter()
        .find(|(typed, _)| *typed == name)
        .map_or(&[], |(_, ids)| ids.as_slice())
}

impl NamedIds {
    /// The tag options named `name`.
    pub fn tag(&self, name: &str) -> &[Uuid] {
        ids_named(&self.tags, name)
    }

    /// The inbox whose address is `address`.
    pub fn inbox(&self, address: &str) -> &[Uuid] {
        ids_named(&self.inboxes, address)
    }

    /// The channels named `name`.
    pub fn channel(&self, name: &str) -> &[Uuid] {
        ids_named(&self.channels, name)
    }

    /// The lowercased user ids of the people `name` names.
    pub fn people(&self, name: &str) -> &[String] {
        ids_named(&self.people, name)
    }

    /// The address the named person `user_id` signs in with. Someone without
    /// an account has none stored: the id made for them is their address.
    pub fn person_address<'a>(&'a self, user_id: &'a str) -> &'a str {
        self.people_addresses.get(user_id).map_or_else(
            || user_id.strip_prefix("macro|").unwrap_or(user_id),
            String::as_str,
        )
    }

    /// The organizers of the events the caller made, lowercased and
    /// distinct, when the search asked for them.
    pub fn own_organizers(&self) -> &OwnOrganizers {
        &self.own_organizers
    }
}

#[cfg(any(test, feature = "test-utils"))]
impl NamedIds {
    /// Names as a lookup resolved them, lowercased.
    pub fn from_parts(
        tags: Vec<(String, Vec<Uuid>)>,
        inboxes: Vec<(String, Vec<Uuid>)>,
        channels: Vec<(String, Vec<Uuid>)>,
    ) -> Self {
        Self {
            tags,
            inboxes,
            channels,
            people: Vec::new(),
            people_addresses: HashMap::new(),
            own_organizers: OwnOrganizers::default(),
        }
    }

    /// These names with `people` resolved too, lowercased.
    pub fn with_people(self, people: Vec<(String, Vec<String>)>) -> Self {
        Self { people, ..self }
    }

    /// These names with the organizers of the caller's events, lowercased.
    pub fn with_own_organizers(self, own_organizers: OwnOrganizers) -> Self {
        Self {
            own_organizers,
            ..self
        }
    }
}

/// `label` as a typed value can hold it: a query's terms drop the phrase
/// quotes they're typed with, so a tag named `Q3 "Plan"` is typed as
/// `tag:"Q3 Plan"`, and a channel named `Launch "beta"` as
/// `in:#"Launch beta"`.
pub fn as_typed(label: &str) -> String {
    label
        .chars()
        .filter(|c| !matches!(c, '"' | '“' | '”' | '„'))
        .collect()
}

/// Distinct lowercased names, in the order typed.
fn distinct(names: &[String]) -> Vec<String> {
    let mut seen: Vec<String> = Vec::new();
    for name in names {
        let name = name.to_lowercase();
        if !seen.contains(&name) {
            seen.push(name);
        }
    }
    seen
}

/// Resolves typed names for one caller.
pub struct OperatorNamesService<S>(pub S);

impl<S: OperatorNameSource> OperatorNamesService<S> {
    /// The accounts that sign in with `addresses`, which are lowercased.
    #[tracing::instrument(
        name = "search.resolve_operator_addresses",
        skip_all,
        fields(search.addresses = addresses.len()),
        err
    )]
    pub async fn accounts(&self, addresses: &[String]) -> Result<AddressAccounts, Report> {
        if addresses.is_empty() {
            return Ok(AddressAccounts::default());
        }
        Ok(AddressAccounts::new(
            self.0.accounts_by_address(addresses).await?,
        ))
    }

    /// Looks up every name in `names`, ignoring case, among what `user` can
    /// search.
    #[tracing::instrument(
        name = "search.resolve_operator_names",
        skip_all,
        fields(
            search.tag_names = names.tags.len(),
            search.inbox_names = names.inboxes.len(),
            search.channel_names = names.channels.len(),
            search.people_names = names.people.len(),
            search.own_organizers = names.own_organizers,
            search.people_names_failed = tracing::field::Empty,
        ),
        err
    )]
    pub async fn resolve(
        &self,
        user: &RoxUserId<Lowercase<'_>>,
        names: &TypedNames,
    ) -> Result<NamedIds, Report> {
        let tag_names = distinct(&names.tags);
        let inbox_names = distinct(&names.inboxes);
        let channel_names = distinct(&names.channels);
        let people_names = distinct(&names.people);

        let tags = async {
            if tag_names.is_empty() {
                return Ok(Vec::new());
            }
            let options = self.0.tag_options(user).await?;
            Ok::<_, Report>(
                tag_names
                    .iter()
                    .map(|name| {
                        let ids = options
                            .iter()
                            .filter(|option| as_typed(&option.label).to_lowercase() == *name)
                            .map(|option| option.option_id)
                            .collect();
                        (name.clone(), ids)
                    })
                    .collect(),
            )
        };
        let inboxes = async {
            if inbox_names.is_empty() {
                return Ok(Vec::new());
            }
            let inboxes = self.0.inboxes(user).await?;
            Ok::<_, Report>(
                inbox_names
                    .iter()
                    .map(|address| {
                        let ids = inboxes
                            .iter()
                            .filter(|inbox| inbox.address.to_lowercase() == *address)
                            .map(|inbox| inbox.link_id)
                            .collect();
                        (address.clone(), ids)
                    })
                    .collect(),
            )
        };
        let own_organizers = async {
            if !names.own_organizers {
                return Ok(OwnOrganizers::default());
            }
            let own = self.0.own_organizers(user).await?;
            Ok::<_, Report>(OwnOrganizers {
                addresses: distinct(&own.addresses),
                group_calendars: distinct(&own.group_calendars),
            })
        };
        let channels = async {
            let mut named = Vec::with_capacity(channel_names.len());
            for name in &channel_names {
                let ids = self
                    .0
                    .channels_named(user, name, MAX_CHANNELS_NAMED)
                    .await?;
                named.push((name.clone(), ids));
            }
            Ok::<_, Report>(named)
        };

        // Each name reads the whole directory, so they run side by side; the
        // search caps how many it sends. A name whose read fails names nobody,
        // as one naming no one does, rather than failing the search.
        let people = async {
            let answers = futures::future::join_all(people_names.iter().map(|name| async move {
                let ids = self.0.people_named(user, name, MAX_PEOPLE_NAMED).await;
                (name.clone(), ids)
            }))
            .await;
            let mut failed = 0_usize;
            let named = answers
                .into_iter()
                .map(|(name, ids)| {
                    let ids = ids.unwrap_or_else(|error| {
                        failed += 1;
                        tracing::warn!(error = ?error, "a person's name could not be read");
                        Vec::new()
                    });
                    (name, ids)
                })
                .collect::<Vec<_>>();
            tracing::Span::current().record("search.people_names_failed", failed);
            Ok::<_, Report>(named)
        };

        let (tags, inboxes, own_organizers, channels, people) =
            tokio::try_join!(tags, inboxes, own_organizers, channels, people)?;
        let mut people_ids: Vec<String> = people.iter().flat_map(|(_, ids)| ids.clone()).collect();
        people_ids.sort_unstable();
        people_ids.dedup();
        let people_addresses = if people_ids.is_empty() {
            HashMap::new()
        } else {
            self.0
                .addresses_of(&people_ids)
                .await?
                .into_iter()
                .collect()
        };
        Ok(NamedIds {
            tags,
            inboxes,
            channels,
            people,
            people_addresses,
            own_organizers,
        })
    }
}
