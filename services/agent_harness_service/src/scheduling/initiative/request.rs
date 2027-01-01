//! What a bot that looks around on its own is asked, and reading its answer.

use std::fmt::Write as _;

use anyhow::{Context, Result};
use nom::bytes::complete::{tag, take_until};
use nom::sequence::{delimited, preceded, terminated};
use nom::{IResult, Parser};
use scheduled_action_core::initiative::answers::Refusal;
use scheduled_action_core::initiative::proposals::{MOST_AT_ONCE, Proposal};
use scheduled_action_core::initiative::settings::ProposalKind;
use scheduled_action_core::initiative::signals::{Signal, SignalKind};
use scheduled_action_core::initiative::{InitiativeBot, Look, Written};

use crate::scheduling::readers::Wording;

#[cfg(test)]
mod test;

/// How to find and write proposals, whatever started the look.
const INSTRUCTIONS: &str = include_str!("instructions.md");
/// The most events named to the bot. The latest come first.
const MOST_EVENTS: usize = 20;

/// What `bot` is asked to do after `look`. `notes` are what it remembers, and
/// `refused` is what its owner doesn't want.
pub(super) fn request(
    bot: &InitiativeBot,
    look: &Look,
    notes: &[String],
    refused: &[Refusal],
    wording: Wording,
) -> String {
    let mut request = match look {
        Look::Scheduled => "Your owner's day starts. Look through what is new and coming up for \
                            them: unanswered mail and messages, today's and tomorrow's calendar, \
                            tasks that are due or stuck, and work of theirs that repeats."
            .to_owned(),
        Look::Events(signals) => events(signals),
    };
    let _ = write!(
        request,
        " Find up to {MOST_AT_ONCE} things to bring them, within what your owner told you to \
         be.\n\nThe kinds you may bring, and no others:\n"
    );
    for kind in &bot.plan.kinds {
        let _ = writeln!(request, "- {}: {}", kind.as_ref(), meaning(*kind));
    }
    request.push('\n');
    request.push_str(INSTRUCTIONS);
    let _ = write!(request, "\nWrite the proposals in {}.", language(wording));
    if !notes.is_empty() {
        let _ = write!(
            request,
            "\n\nYour notes about your owner:\n<notes>\n{}\n</notes>",
            notes.join("\n")
        );
    }
    if !bot.recent_proposals.is_empty() {
        let _ = write!(
            request,
            "\n\nWhat you brought lately, the newest first:\n<before>\n{}\n</before>",
            bot.recent_proposals.join("\n---\n")
        );
    }
    if !refused.is_empty() {
        request.push_str(
            "\n\nWhat your owner told you not to bring again, named as you named it. After \
             \"and anything like it\", leave out whatever they would call the same:\n<refused>\n",
        );
        for refusal in refused {
            let like = if refusal.similar {
                ", and anything like it"
            } else {
                ""
            };
            let _ = writeln!(
                request,
                "- {}: {}{like}",
                refusal.kind.as_ref(),
                refusal.title
            );
        }
        request.push_str("</refused>");
    }
    request
}

fn events(signals: &[Signal]) -> String {
    let mut text = "Something just reached your owner. Read these items first, and what they \
                    belong to when you need it:\n"
        .to_owned();
    for signal in signals.iter().take(MOST_EVENTS) {
        let _ = writeln!(
            text,
            "- {}: {} {}",
            happened(signal.kind),
            signal.entity_type,
            signal.entity_id
        );
    }
    if let Some(more @ 1..) = signals.len().checked_sub(MOST_EVENTS) {
        let _ = writeln!(text, "- and {more} more, which you can find by their date");
    }
    text.push_str("\nBring only what these events call for.");
    text
}

const fn happened(kind: SignalKind) -> &'static str {
    match kind {
        SignalKind::Mail => "mail arrived",
        SignalKind::Message => "somebody wrote to them",
        SignalKind::Comment => "somebody commented",
        SignalKind::Task => "a task was given to them",
        SignalKind::Shared => "something was shared with them",
        SignalKind::Meeting => "a meeting is about to start",
        SignalKind::Reminder => "their reminder came due",
    }
}

const fn meaning(kind: ProposalKind) -> &'static str {
    match kind {
        ProposalKind::Scenario => {
            "work in several steps that you could take off their hands now, such as preparing \
             answers to three letters and a table for the call"
        }
        ProposalKind::Automation => {
            "work that you saw repeat at least three times and that could run by itself; say when \
             it would run and what it would do"
        }
        ProposalKind::Collection => {
            "existing items that belong together and that they need now, each with a word on why"
        }
        ProposalKind::Brief => {
            "what to know before something coming up, or the point of something long"
        }
        ProposalKind::Insight => {
            "something in their work that is easy to miss: a risk, a contradiction, a promise \
             nobody kept, a change over time"
        }
    }
}

const fn language(wording: Wording) -> &'static str {
    match wording {
        // English texts also go to those whose language has none.
        Wording::English => {
            "the language your owner writes in, judged by what they wrote themselves, or in \
             English when you saw nothing of theirs"
        }
        Wording::Russian => "Russian",
    }
}

/// What lies between `open` and `close`, wherever they come next.
fn between<'a>(open: &str, close: &str, input: &'a str) -> IResult<&'a str, &'a str> {
    delimited((take_until(open), tag(open)), take_until(close), tag(close)).parse(input)
}

/// What `output` proposes, or why it proposes nothing.
pub(super) fn written(output: &str) -> Result<Written> {
    let proposals = proposals(output)?;
    let silence = between("<silence>", "</silence>", output).ok();
    Ok(Written {
        silence: silence
            .filter(|_| proposals.is_empty())
            .map(|(_, said)| said.trim().to_owned()),
        proposals,
    })
}

/// The proposals in the last `<proposals>` tags of `output`, none when they are
/// empty. An answer without them was cut off or isn't meant for the owner. One
/// that isn't written as asked is left out.
fn proposals(output: &str) -> Result<Vec<Proposal>> {
    let (mut rest, mut section) = between("<proposals>", "</proposals>", output)
        .ok()
        .context("the bot's answer holds no proposals")?;
    while let Ok((after, later)) = between("<proposals>", "</proposals>", rest) {
        (rest, section) = (after, later);
    }
    if section.trim().is_empty() {
        return Ok(Vec::new());
    }
    let mut found = Vec::new();
    let mut left = section;
    while let Ok((after, written)) = between("<proposal ", "</proposal>", left) {
        found.extend(proposal(written));
        left = after;
    }
    anyhow::ensure!(!found.is_empty(), "none of the bot's proposals can be read");
    Ok(found)
}

fn proposal(written: &str) -> Option<Proposal> {
    let (body, kind) = preceded(
        tag::<_, _, nom::error::Error<&str>>("kind=\""),
        terminated(take_until("\""), tag("\">")),
    )
    .parse(written)
    .ok()?;
    let part = |open, close| Some(between(open, close, body).ok()?.1.trim().to_owned());
    Some(Proposal {
        kind: kind.parse().ok()?,
        title: part("<title>", "</title>")?,
        text: part("<text>", "</text>")?,
        offer: part("<offer>", "</offer>"),
    })
}
