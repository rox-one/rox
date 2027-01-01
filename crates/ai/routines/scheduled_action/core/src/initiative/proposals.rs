//! What a bot brings its owner.

use super::settings::{InitiativePlan, ProposalKind};
use inert::inert;

mod inert;

#[cfg(test)]
mod test;

/// The most a bot brings at once.
pub const MOST_AT_ONCE: usize = 3;

/// One thing a bot brings its owner.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Proposal {
    /// What it is.
    pub kind: ProposalKind,
    /// Names it in a few words, as plain text.
    pub title: String,
    /// What the bot noticed, or the brief or collection itself, as Rox
    /// Markdown.
    pub text: String,
    /// What the bot will do if its owner asks for it.
    pub offer: Option<String>,
}

impl Proposal {
    /// It on one line per part and with nothing that loads by itself, or
    /// `None` when it says nothing or, being work, doesn't say what the bot
    /// would do.
    fn tidied(self) -> Option<Self> {
        let title = inert_line(&self.title);
        let text = inert(self.text.trim());
        let offer = self.offer.map(|offer| inert_line(&offer));
        let offer = offer.filter(|offer| !offer.is_empty());
        let is_work = matches!(self.kind, ProposalKind::Scenario | ProposalKind::Automation);
        if title.is_empty() || text.is_empty() || (is_work && offer.is_none()) {
            return None;
        }
        Some(Self {
            kind: self.kind,
            title,
            text,
            offer,
        })
    }
}

/// Those of `found` that `plan` lets the bot bring, a few at most.
pub(super) fn allowed(found: Vec<Proposal>, plan: &InitiativePlan) -> Vec<Proposal> {
    found
        .into_iter()
        .filter(|proposal| plan.kinds.contains(&proposal.kind))
        .filter_map(Proposal::tidied)
        .take(MOST_AT_ONCE)
        .collect()
}

/// `text` on one line, with nothing that loads by itself.
pub(super) fn inert_line(text: &str) -> String {
    inert(&one_line(text))
}

/// `text` with every run of white space as one space.
pub(super) fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}
