//! The address shown and copied beside an account's name.
//!
//! A person's is the email their id carries, unless they chose to be shown by
//! their Rox address. An agent teammate's account is
//! made with a placeholder under the reserved `.invalid` domain, which nobody
//! can mail, so its address is its mailbox's, read from agent_mailbox, and it
//! has none until that mailbox is ready. A placeholder is never shown.

use std::collections::HashMap;

use agent_mailbox_core::ports::MailboxAddresses;
use rox_user_id::cowlike::CowLike;
use rox_user_id::email::ReadEmailParts;
use rox_user_id::user_id::{RoxUserId, RoxUserIdStr};
use shared_types::user::UserName;

#[cfg(test)]
mod test;

/// Where the addresses people chose to be shown by are kept.
pub trait PersonAddresses: Send + Sync + 'static {
    /// Why a read failed.
    type Err: std::fmt::Display + Send;

    /// The address each of `people` chose to show, by id in lower case. A
    /// person who is shown by their own email is left out.
    fn chosen_addresses(
        &self,
        people: &[String],
    ) -> impl Future<Output = Result<HashMap<String, String>, Self::Err>> + Send;
}

/// Reads the address to show for each account.
pub struct ShownEmails<Addresses, People> {
    addresses: Addresses,
    people: People,
}

impl<Addresses: MailboxAddresses, People: PersonAddresses> ShownEmails<Addresses, People> {
    /// Read agent teammates' addresses from `addresses`, and the ones people
    /// chose from `people`.
    pub fn new(addresses: Addresses, people: People) -> Self {
        Self { addresses, people }
    }

    /// Set each name's `email` to the address to show for its account.
    pub async fn fill(&self, names: &mut [UserName]) {
        let ids: Vec<&str> = names.iter().map(|name| name.id.as_str()).collect();
        let emails = self.emails(&ids).await;
        for (name, email) in names.iter_mut().zip(emails) {
            name.email = email;
        }
    }

    /// The address to show for each of `ids`, in order: `None` for an id that
    /// is not an account id, for an agent teammate without a ready mailbox,
    /// and for every person while their choices can't be read: showing the
    /// email of someone who hid it is worse than showing none.
    #[tracing::instrument(
        name = "user.shown_emails",
        skip_all,
        fields(account_count = ids.len(), agent_count = tracing::field::Empty)
    )]
    pub async fn emails(&self, ids: &[&str]) -> Vec<Option<String>> {
        let accounts: Vec<Option<Account>> = ids.iter().map(|id| Account::parse(id)).collect();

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

        let (addresses, chosen) =
            futures::join!(self.addresses_of(&agents), self.chosen_by(&people));

        accounts
            .into_iter()
            .map(|account| match account? {
                Account::Person { id, email } => {
                    let chosen = chosen.as_ref()?;
                    Some(chosen.get(&id).cloned().unwrap_or(email))
                }
                Account::Agent(agent) => addresses.get(&agent).cloned(),
            })
            .collect()
    }

    /// The address a person chose to be shown by. Unlike [`Self::emails`],
    /// never falls back to the one they sign in with.
    pub async fn chosen(&self, id: &str) -> Option<String> {
        let id = id.to_lowercase();
        self.chosen_by(std::slice::from_ref(&id)).await?.remove(&id)
    }

    /// The addresses people chose, by id, or `None` when they can't be read.
    async fn chosen_by(&self, people: &[String]) -> Option<HashMap<String, String>> {
        if people.is_empty() {
            return Some(HashMap::new());
        }

        self.people
            .chosen_addresses(people)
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
