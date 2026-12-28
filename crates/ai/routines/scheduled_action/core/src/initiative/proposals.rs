//! What a bot brings its owner.

use super::settings::{InitiativePlan, ProposalKind};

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
    /// It on one line per part and without what would load by itself, or
    /// `None` when it says nothing or, being work, doesn't say what the bot
    /// would do.
    fn tidied(self) -> Option<Self> {
        let title = without_images(&one_line(&self.title));
        let text = without_images(self.text.trim());
        let offer = self.offer.map(|offer| without_images(&one_line(&offer)));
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

fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// An image loads as soon as its message is shown, and its address could carry
/// out what the bot read. As a link it waits for the owner. The database can't
/// hold U+0000.
fn without_images(text: &str) -> String {
    let text = text.replace('\0', "").replace("![", "[");
    let mut safe = String::with_capacity(text.len());
    let mut rest = text.as_str();
    while let Some(at) = rest.find('<') {
        let (before, tag) = rest.split_at(at);
        safe.push_str(before);
        let is_image = tag
            .get(1..4)
            .is_some_and(|name| name.eq_ignore_ascii_case("img"));
        safe.push_str(if is_image { "&lt;" } else { "<" });
        rest = &tag[1..];
    }
    safe.push_str(rest);
    safe
}
