//! Viewer-scoped directory records, distinct from public user profiles.

use super::{list::ContactList, page::ContactCursor};
use rox_user_id::user_id::RoxUserIdStr;
use uuid::Uuid;

#[cfg(test)]
mod test;

/// Stable identity of one viewer's directory entry for a person.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct ContactId(Uuid);

impl ContactId {
    /// Derive an identity from the viewer and target, never from mutable names.
    pub fn for_viewer(viewer: &RoxUserIdStr<'_>, user: &RoxUserIdStr<'_>) -> Self {
        let namespace = Uuid::new_v5(&Uuid::NAMESPACE_OID, viewer.as_ref().as_bytes());
        Self(Uuid::new_v5(&namespace, user.as_ref().as_bytes()))
    }

    /// The globally scoped normalized-record identifier.
    pub fn as_uuid(self) -> Uuid {
        self.0
    }
}

/// Structured name resolved by the name owner, with profile-over-address-book precedence.
#[derive(Clone, Debug)]
pub struct ContactName {
    /// Person whose name was resolved.
    pub user_id: RoxUserIdStr<'static>,
    /// Their account's address, or the one in the id of someone without an account.
    pub address: String,
    /// First name, when known.
    pub first_name: Option<String>,
    /// Last name, when known.
    pub last_name: Option<String>,
}

impl ContactName {
    /// Someone nothing is known of but their id, which holds their address.
    pub fn unknown(user_id: RoxUserIdStr<'static>) -> Self {
        Self {
            address: user_id.email_str().to_owned(),
            user_id,
            first_name: None,
            last_name: None,
        }
    }

    /// Match the existing display-name behavior, omitting empty and legacy N/A parts.
    pub fn display_name(&self) -> Option<String> {
        let name = [self.first_name.as_deref(), self.last_name.as_deref()]
            .into_iter()
            .flatten()
            .filter(|part| !part.is_empty() && *part != "N/A")
            .collect::<Vec<_>>()
            .join(" ");
        (!name.is_empty()).then_some(name)
    }
}

/// One authorized directory entry with a viewer-specific resolved name.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Contact {
    /// Identity of this viewer/person relationship, not the target user identity.
    pub id: ContactId,
    /// Target user identifier, possibly of someone without a Macro account.
    pub user_id: RoxUserIdStr<'static>,
    /// Their account's address, or the one in the id of someone without an
    /// account. Never taken from the id of an account.
    pub address: String,
    /// Resolved name. None lets each surface apply its existing email fallback.
    pub name: Option<String>,
    /// The viewer's lists the person is in, read from the list-aware directory
    /// whichever store chose the person. Empty for the viewer, for a person
    /// only the legacy graph knows, and from reads that do not resolve lists
    /// (people search).
    pub lists: Vec<ContactList>,
}

impl Contact {
    /// The directory entry `viewer` has for the person `name` resolves.
    pub fn named(viewer: &RoxUserIdStr<'_>, name: ContactName, lists: Vec<ContactList>) -> Self {
        Self {
            id: ContactId::for_viewer(viewer, &name.user_id),
            name: name.display_name(),
            user_id: name.user_id,
            address: name.address,
            lists,
        }
    }

    /// What names the person when they have no name: their address before the @.
    pub fn local_part(&self) -> &str {
        self.address.split('@').next().unwrap_or(&self.address)
    }
}

/// A bounded, enriched contact page in contact-ID order.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ContactPage {
    /// Authorized directory entries, including self at its sorted position.
    pub contacts: Vec<Contact>,
    /// Source continuation, preserved even if a page has no valid entries.
    pub next_cursor: Option<ContactCursor>,
}
