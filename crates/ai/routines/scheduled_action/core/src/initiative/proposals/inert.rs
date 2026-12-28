//! Text of a bot that nothing loads from until its owner acts.
//!
//! The chat loads more than pictures as soon as it draws a message: videos,
//! HTML, and the preview of every link, a bare address included. A letter from
//! a stranger can start a look, so an address in a proposal could carry out
//! what the bot read. This keeps only what is known to stay inside Rox:
//! mentions of items, made anew from the fields they need, and the emphasis,
//! lists and headings of Markdown. All else is shown as the characters it is.
//!
//! `fixtures/inert.json` holds what goes in and what comes out.
//! `packages/lexical-core/tests/bot-proposal-text.test.ts` reads the same file
//! with the chat's own parser.

use chrono::{DateTime, SecondsFormat, Utc};
use nom::bytes::complete::{tag, take_until, take_while1};
use nom::combinator::recognize;
use nom::sequence::{delimited, pair, terminated};
use nom::{IResult, Parser};
use serde_json::{Map, Value, json};

#[cfg(test)]
mod test;

/// The longest id or parameter a mention may hold.
const LONGEST_FIELD: usize = 200;

/// `text` with item mentions and simple formatting, and all else inert.
pub(super) fn inert(text: &str) -> String {
    let mut safe = String::with_capacity(text.len());
    // Text and the labels of dropped items are escaped together: an address or
    // a tag could be put together from pieces that are harmless alone.
    let mut pending = String::new();
    let mut rest = text;
    while let Some((before, item, after)) = next_item(rest) {
        pending.push_str(before);
        match mention(&item) {
            Some(mention) => {
                plain(&pending, &mut safe);
                pending.clear();
                safe.push_str(&mention);
            }
            None => pending.push_str(&label(item.body)),
        }
        rest = after;
    }
    pending.push_str(rest);
    plain(&pending, &mut safe);
    safe
}

/// `<m-name>body</m-name>` in a text.
struct Item<'a> {
    name: &'a str,
    body: &'a str,
}

/// The first item in `text`, with what is before and after it.
fn next_item(text: &str) -> Option<(&str, Item<'_>, &str)> {
    text.match_indices("<m-").find_map(|(at, _)| {
        let (before, from) = text.split_at(at);
        let (after, item) = item(from).ok()?;
        Some((before, item, after))
    })
}

fn item(text: &str) -> IResult<&str, Item<'_>> {
    let is_name = |c: char| c.is_ascii_lowercase() || c == '-';
    let name = recognize(pair(tag("m-"), take_while1(is_name)));
    let (rest, name) = delimited(tag("<"), name, tag(">")).parse(text)?;
    let closing = format!("</{name}>");
    let (rest, body) =
        terminated(take_until(closing.as_str()), tag(closing.as_str())).parse(rest)?;
    Ok((rest, Item { name, body }))
}

/// The mention again from the fields it needs, if it is of a kind that asks
/// only Rox for what it shows. Its label isn't kept: the chat reads the name
/// of the item itself.
fn mention(item: &Item<'_>) -> Option<String> {
    let name = item.name;
    let body: Map<String, Value> = serde_json::from_str(item.body).ok()?;
    let field = |key: &str| body.get(key)?.as_str().filter(|value| is_field(value));
    let made = match name {
        "m-document-mention" => {
            let params: Map<String, Value> = body
                .get("blockParams")
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
                .filter(|(key, value)| is_field(key) && value.as_str().is_some_and(is_field))
                .map(|(key, value)| (key.clone(), value.clone()))
                .collect();
            json!({
                "documentId": field("documentId")?,
                "documentName": "",
                "blockName": field("blockName")?,
                "blockParams": params,
            })
        }
        "m-agent-session-mention" => json!({ "id": field("id")?, "label": "" }),
        "m-date-mention" => {
            let date = DateTime::parse_from_rfc3339(field("date")?).ok()?;
            let shown = body.get("displayFormat").and_then(Value::as_str);
            json!({
                "date": date.with_timezone(&Utc).to_rfc3339_opts(SecondsFormat::Secs, true),
                "displayFormat": shown
                    .filter(|shown| is_shown_date(shown))
                    .map_or_else(|| date.format("%Y-%m-%d").to_string(), str::to_owned),
            })
        }
        _ => return None,
    };
    Some(format!("<{name}>{made}</{name}>"))
}

/// Ids, times and names of parameters: nothing that Markdown needs, and a dot
/// only before a digit, which no address has at its end.
fn is_field(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= LONGEST_FIELD
        && value.split('.').skip(1).all(|part| {
            part.bytes()
                .next()
                .is_some_and(|first| first.is_ascii_digit())
        })
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_:+.".contains(&b))
}

/// A date as people write it, in any language.
fn is_shown_date(shown: &str) -> bool {
    !shown.trim().is_empty()
        && shown.len() <= LONGEST_FIELD
        && shown
            .chars()
            .all(|c| c.is_alphanumeric() || " ,:-".contains(c))
}

/// What to call a mention that isn't kept.
fn label(body: &str) -> String {
    let body: Map<String, Value> = serde_json::from_str(body).unwrap_or_default();
    [
        "displayName",
        "documentName",
        "name",
        "label",
        "displayFormat",
    ]
    .iter()
    .filter_map(|key| body.get(*key)?.as_str())
    .find(|label| !label.trim().is_empty())
    .unwrap_or_default()
    .to_owned()
}

/// Write `text` so that no tag, link, picture, code or address comes of it.
/// An escaped dot or colon tells the chat to leave an address as text. The
/// database can't hold U+0000.
fn plain(text: &str, safe: &mut String) {
    let mut before = None;
    let mut chars = text.chars().filter(|c| *c != '\0').peekable();
    while let Some(c) = chars.next() {
        let next = chars.peek().copied();
        let joins = next.is_some_and(|next| !next.is_whitespace());
        let is_digit = |c: Option<char>| c.is_some_and(|c| c.is_ascii_digit());
        let escaped = match c {
            // No escape stops a tag that is looked for anywhere in a line.
            '<' if joins => {
                safe.push('‹');
                before = Some(c);
                continue;
            }
            '\\' | '[' | ']' | '`' => true,
            '(' => before == Some(']'),
            // `//localhost` and `//1.2.3.4` are addresses without a colon or a name.
            '/' => before == Some('/'),
            '@' => joins && before.is_some_and(|before| !before.is_whitespace()),
            '&' => joins,
            // 1.5 and 10:30 stay as they are.
            '.' | ':' => joins && !(is_digit(before) && is_digit(next)),
            _ => false,
        };
        if escaped {
            safe.push('\\');
        }
        safe.push(c);
        before = Some(c);
    }
}
