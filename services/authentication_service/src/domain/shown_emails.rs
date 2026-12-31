//! The address shown and copied beside an account's name.
//!
//! A person's is their Rox address, made of the handle they chose. The email
//! they sign in with, which their id carries, is theirs alone: someone without
//! a handle shows no address. Only an id nobody has an account for keeps the
//! address in it, the one its inviter typed. An agent teammate's account is
//! made with a placeholder under the reserved `.invalid` domain, which nobody
//! can mail, so its address is its mailbox's, read from agent_mailbox, and it
//! has none until that mailbox is ready. A placeholder is never shown.

use std::collections::HashMap;

use agent_mailbox_core::ports::MailboxAddresses;
use rox_user_id::cowlike::CowLike;
use rox_user_id::email::ReadEmailParts;
use rox_user_id::user_id::{RoxUserId, RoxUserIdStr};
use shared_types::user::{AccountStatus, UserName};

#[cfg(test)]
mod test;

/// A person's address at Rox, made of their handle.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RoxAddress {
    /// The address itself.
    pub address: String,
    /// Whether the person chose to be written to at it.
    pub takes_mail: bool,
}

/// Where people's Rox addresses are kept.
pub trait PersonAddresses: Send + Sync + 'static {
    /// Why a read failed.
    type Err: std::fmt::Display + Send;

    /// Each of `people` who has, or had, an account, by id in lower case, with
    /// their Rox address if they have a handle.
    fn rox_addresses(
        &self,
        people: &[String],
    ) -> impl Future<Output = Result<HashMap<String, Option<RoxAddress>>, Self::Err>> + Send;

    /// The address the person `id` signs in with, or `None` when nobody has an
    /// account by that id.
    fn sign_in_address(
        &self,
        id: &str,
    ) -> impl Future<Output = Result<Option<String>, Self::Err>> + Send;
}

/// Reads the address to show for each account.
pub struct ShownEmails<Addresses, People> {
    addresses: Addresses,
    people: People,
}

impl<Addresses: MailboxAddresses, People: PersonAddresses> ShownEmails<Addresses, People> {
    /// Read agent teammates' addresses from `addresses`, and people's from
    /// `people`.
    pub fn new(addresses: Addresses, people: People) -> Self {
        Self { addresses, people }
    }

    /// Set each name's `shown_email` to the address to show for its account, and
    /// `email` to it when letters may be sent there. There is none to show
    /// for an id that is not an account id, for an agent teammate without a
    /// ready mailbox, for a person without a handle, and for every person
    /// while their addresses can't be read. The email they sign in with never
    /// stands in for a missing one.
    #[tracing::instrument(
        name = "user.shown_emails",
        skip_all,
        fields(account_count = names.len(), agent_count = tracing::field::Empty)
    )]
    pub async fn fill(&self, names: &mut [UserName]) {
        let accounts: Vec<Option<Account>> =
            names.iter().map(|name| Account::parse(&name.id)).collect();

        let agents: Vec<RoxUserIdStr<'static>> = accounts
            .iter()
            .flatten()
            .filter_map(|account| match account {
                Account::Person { .. } => None,
                Account::Agent(agent) => Some(agent.clone()),
            })
            .collect();
        let people: Vec<String> = accounts
            .iter()
            .flatten()
            .filter_map(|account| match account {
                Account::Person { id, .. } => Some(id.clone()),
                Account::Agent(_) => None,
            })
            .collect();
        tracing::Span::current().record("agent_count", agents.len());

        let (mailboxes, people) =
            futures::join!(self.addresses_of(&agents), self.people_by_id(&people));

        for (name, account) in names.iter_mut().zip(accounts) {
            let shown = match account {
                Some(Account::Person { id, email }) => {
                    // Nobody ever signed in with it: whoever holds this id got
                    // the address from the person who typed it. A deleted
                    // person's is still theirs.
                    let invited = name.status == AccountStatus::NoAccount
                        && people
                            .as_ref()
                            .is_some_and(|known| !known.contains_key(&id));
                    if invited {
                        Some(RoxAddress {
                            address: email,
                            takes_mail: true,
                        })
                    } else {
                        people.as_ref().and_then(|known| known.get(&id).cloned()?)
                    }
                }
                Some(Account::Agent(agent)) => {
                    mailboxes.get(&agent).cloned().map(|address| RoxAddress {
                        address,
                        takes_mail: true,
                    })
                }
                None => None,
            };
            name.email = shown
                .as_ref()
                .filter(|shown| shown.takes_mail)
                .map(|shown| shown.address.clone());
            name.shown_email = shown.map(|shown| shown.address);
        }
    }

    /// The Rox address a person chose to be written to at. Never falls back to
    /// the one they sign in with.
    pub async fn chosen(&self, id: &str) -> Option<String> {
        let id = id.to_lowercase();
        self.people_by_id(std::slice::from_ref(&id))
            .await?
            .remove(&id)?
            .filter(|own| own.takes_mail)
            .map(|own| own.address)
    }

    /// The address to show the person `id` themselves: the Rox address they
    /// chose, else the email they sign in with.
    pub async fn own(&self, id: &str) -> Option<String> {
        if let Some(chosen) = self.chosen(id).await {
            return Some(chosen);
        }
        match Account::parse(id)? {
            Account::Person { email, .. } => match self.people.sign_in_address(id).await {
                Ok(stored) => Some(stored.unwrap_or(email)),
                Err(error) => {
                    tracing::warn!(error = %error, "the person's own address is unavailable");
                    None
                }
            },
            Account::Agent(agent) => self
                .addresses_of(std::slice::from_ref(&agent))
                .await
                .remove(&agent),
        }
    }

    /// The accounts among `people` with their Rox addresses, by id. `None` when
    /// they can't be read: that shows nobody's address rather than failing the
    /// names around it.
    async fn people_by_id(&self, people: &[String]) -> Option<HashMap<String, Option<RoxAddress>>> {
        if people.is_empty() {
            return Some(HashMap::new());
        }

        self.people
            .rox_addresses(people)
            .await
            .inspect_err(|error| tracing::error!(error = %error, "shown addresses unavailable"))
            .ok()
    }

    /// The agents' mailbox addresses, by agent. A failed read shows no
    /// agent's address rather than failing the names around it.
    async fn addresses_of(
        &self,
        agents: &[RoxUserIdStr<'static>],
    ) -> HashMap<RoxUserIdStr<'static>, String> {
        if agents.is_empty() {
            return HashMap::new();
        }

        match self.addresses.ready_addresses(agents).await {
            Ok(addresses) => addresses
                .into_iter()
                .map(|mailbox| (mailbox.agent, mailbox.address))
                .collect(),
            Err(error) => {
                tracing::warn!(error = %error, "agent mailbox addresses unavailable");
                HashMap::new()
            }
        }
    }
}

/// An account, as its id says.
enum Account {
    /// An account with a real email, and its id in lower case.
    Person { id: String, email: String },
    /// An agent teammate's account, made with a placeholder address.
    Agent(RoxUserIdStr<'static>),
}

impl Account {
    /// The account `id` names, or `None` when it is not a `macro|` id.
    fn parse(id: &str) -> Option<Self> {
        let parsed = RoxUserId::parse_from_str(id).ok()?;
        let domain = parsed.email_part().domain_part().to_owned();
        let is_placeholder = domain
            .rsplit('.')
            .next()
            .is_some_and(|top_level| top_level.eq_ignore_ascii_case("invalid"));

        if !is_placeholder {
            return Some(Self::Person {
                id: id.to_lowercase(),
                email: parsed.email_str().to_owned(),
            });
        }

        let agent = RoxUserIdStr::parse_from_str(id).ok()?.into_owned();
        Some(Self::Agent(agent))
    }
}
