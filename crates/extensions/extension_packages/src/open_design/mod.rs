//! Server side of `rox.open-design`: the agent tools `choose-template` and
//! `create-deck`, and the input and output of `read-deck` and `edit-deck`.
//!
//! `choose-template` and `create-deck` are pure: they check the input and
//! return what the package's chat cards act on. The template picker card sends
//! the person's pick back as the next input of the session; the deck card
//! creates the deck document in the web app (`Host.documents.create`) once per
//! call and opens it beside the chat, so a repeated call has no second effect.
//!
//! `read-deck` and `edit-deck` run in the document service, which reads the
//! deck file and saves the edited one as a new version; this module only
//! turns the deck into text and applies exact text changes.

mod deck_text;
mod impls;
#[cfg(test)]
mod test;

pub use deck_text::{EditError, Replacement, deck_text, replace_text};
pub use impls::*;
