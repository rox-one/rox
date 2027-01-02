//! What a look gives its model to read: one short line about each of the
//! owner's items that may matter, and the text of the few that do. Code puts
//! it together with the tools a bot may read with, as the owner, so the model
//! needs no tools, and no more of the owner's life leaves than is asked about.

use std::collections::{BTreeMap, HashSet};
use std::fmt::Write as _;

use anyhow::{Result, ensure};
use chrono::{DateTime, Duration, Utc};
use documents_core::models::{ASSIGNEES_PROPERTY_ID, STATUS_PROPERTY_ID};
use nom::character::complete::{char, usize as number};
use nom::sequence::delimited;
use nom::{IResult, Parser};
use scheduled_action_core::initiative::signals::Signal;
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use super::request::happened;
use crate::private_budget::{cut, estimated};

#[cfg(test)]
mod test;

/// The system property with the day a task is due.
const DUE_DATE_PROPERTY_ID: &str = "00000001-0000-0000-0000-000000000004";

/// How far back a look reads at most: over a weekend.
const LONGEST_BACK: Duration = Duration::days(3);
/// How far ahead it reads the calendar.
const AHEAD: Duration = Duration::hours(36);
/// How far back it looks for mail that repeats.
const REPEATS_BACK: Duration = Duration::days(30);
/// How often something was done before it counts as repeating.
const REPEATS: usize = 3;

const MOST_MAIL: usize = 20;
const MOST_TASKS: usize = 12;
const MOST_MEETINGS: usize = 12;
const MOST_CHATS: usize = 6;
const MOST_DOCUMENTS: usize = 8;
const MOST_REPEATS: usize = 4;
/// The most sent mail looked through for what repeats.
const MOST_SENT: usize = 150;

/// The longest name or subject in a line, in characters.
const LONGEST_NAME: usize = 90;
/// The longest piece of text in a line.
const LONGEST_SNIPPET: usize = 130;
/// The longest message of an opened item.
const LONGEST_MESSAGE: usize = 1_200;
/// The most messages of an opened item, the latest ones.
const MOST_MESSAGES: usize = 8;

/// Reads as the owner. Its futures are boxed because tests replace it.
#[async_trait::async_trait]
pub(super) trait Reads: Send + Sync {
    /// What `tool` answers `asked`, or `None` when it could not be read.
    async fn read(&self, tool: &'static str, asked: Value) -> Option<Value>;
}

/// Where an item can be read.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
enum Source {
    Mail(String),
    Channel(String),
    Document(String),
    /// A project of tasks, by its discussion.
    Initiative(String),
    Event {
        id: String,
        occurrence: Option<String>,
    },
}

/// Something of the owner's the model may choose.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Item {
    /// The heading it is listed under.
    group: &'static str,
    line: String,
    source: Source,
    /// What the app calls its kind, when that is known. Any other name would
    /// show a broken mention.
    block: Option<&'static str>,
}

impl Item {
    /// The tag the chat shows as the item itself.
    fn mention(&self) -> Option<String> {
        let (id, params) = match &self.source {
            Source::Event {
                id,
                occurrence: Some(key),
            } => (id, json!({ "occurrenceKey": key })),
            Source::Mail(id)
            | Source::Channel(id)
            | Source::Document(id)
            | Source::Initiative(id)
            | Source::Event { id, .. } => (id, json!({})),
        };
        let mention = json!({
            "documentId": id,
            "documentName": "",
            "blockName": self.block?,
            "blockParams": params,
        });
        Some(format!(
            "<m-document-mention>{mention}</m-document-mention>"
        ))
    }
}

/// `text` with each `[2]` turned into a mention of the second of `items`. The
/// model never sees an id, so it can't invent one.
pub(super) fn with_mentions(text: &str, items: &[Item]) -> String {
    replace_numbers(text, |number| items.get(number.checked_sub(1)?)?.mention())
}

/// `text` without the numbers of `items`, for what is shown as plain text.
pub(super) fn without_numbers(text: &str, items: &[Item]) -> String {
    let text = replace_numbers(text, |number| {
        (1..=items.len()).contains(&number).then(String::new)
    });
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn replace_numbers(text: &str, with: impl Fn(usize) -> Option<String>) -> String {
    fn named(from: &str) -> IResult<&str, usize> {
        delimited(char('['), number, char(']')).parse(from)
    }
    let mut replaced = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find('[') {
        let (before, from) = rest.split_at(at);
        replaced.push_str(before);
        let found = named(from).ok();
        let found = found.and_then(|(after, number)| Some((after, with(number)?)));
        rest = if let Some((after, new)) = found {
            replaced.push_str(&new);
            after
        } else {
            replaced.push('[');
            &from[1..]
        };
    }
    replaced.push_str(rest);
    replaced
}

/// Those of `items` the model chose by `numbers`, at most `most`.
pub(super) fn numbered(items: &[Item], numbers: &[usize], most: usize) -> Vec<Item> {
    let mut chosen: Vec<Item> = Vec::new();
    for number in numbers {
        if let Some(item) = number.checked_sub(1).and_then(|at| items.get(at))
            && chosen.len() < most
            && !chosen.contains(item)
        {
            chosen.push(item.clone());
        }
    }
    chosen
}

/// `text` as one line of at most `longest` characters, fit to quote to a
/// model: secrets masked, addresses of pages left out (they are long and say
/// little) and nothing that could end the tags it is quoted in.
pub(super) fn clean(text: &str, longest: usize) -> String {
    let masked = secret_masking::mask(text);
    let words: Vec<&str> = masked
        .text
        .split_whitespace()
        .map(|word| if word.contains("://") { "(link)" } else { word })
        .collect();
    let line = words.join(" ").replace('<', "‹").replace('>', "›");
    match line.char_indices().nth(longest) {
        Some((end, _)) => format!("{}…", line[..end].trim_end()),
        None => line,
    }
}

#[derive(Deserialize)]
struct Listed {
    items: Vec<Entity>,
}

#[derive(Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum Entity {
    Email {
        id: String,
        subject: Option<String>,
        snippet: Option<String>,
        sender_name: Option<String>,
        sender_email: Option<String>,
        is_read: bool,
    },
    Document {
        id: String,
        name: String,
        file_type: Option<String>,
        sub_type: Option<String>,
    },
    Channel {
        id: String,
        name: Option<String>,
    },
    #[serde(other)]
    Other,
}

#[derive(Deserialize)]
struct Calendar {
    events: Vec<Meeting>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Meeting {
    event_id: String,
    title: String,
    start_local: String,
    end_local: String,
    recurrence_id: Option<String>,
    location: Option<String>,
    attendee_count: usize,
    my_response: Option<String>,
}

#[derive(Deserialize)]
struct Channel {
    messages: Vec<Message>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Message {
    sender_id: String,
    sender_name: Option<String>,
    content: String,
    created_at: DateTime<Utc>,
    deleted_at: Option<DateTime<Utc>>,
}

impl Message {
    /// Whether a person wrote it and it is still there.
    fn counts(&self) -> bool {
        self.deleted_at.is_none() && !self.sender_id.starts_with("bot|")
    }

    fn sender<'a>(&'a self, owner: &str) -> &'a str {
        if self.sender_id == owner {
            return "your owner";
        }
        let address = self.sender_id.trim_start_matches("macro|");
        self.sender_name.as_deref().unwrap_or(address)
    }
}

/// Reads everything a look needs.
pub(super) struct Gatherer<'a> {
    pub(super) reads: &'a dyn Reads,
    /// The owner's user id.
    pub(super) owner: &'a str,
    pub(super) now: DateTime<Utc>,
}

impl Gatherer<'_> {
    async fn ask<T: DeserializeOwned>(&self, tool: &'static str, asked: Value) -> Option<T> {
        let answer = self.reads.read(tool, asked).await?;
        // The error would quote what was read.
        let answer = serde_json::from_value(answer).ok();
        if answer.is_none() {
            tracing::warn!(tool, "a tool answered in another shape");
        }
        answer
    }

    async fn list(&self, asked: Value) -> Option<Vec<Entity>> {
        let listed: Option<Listed> = self.ask("ListEntities", asked).await;
        listed.map(|listed| listed.items)
    }

    /// What is new and coming up since `last` look, and, when `repeating`, what
    /// the owner does again and again. What matters the most comes first.
    pub(super) async fn day(
        &self,
        last: Option<DateTime<Utc>>,
        repeating: bool,
    ) -> Result<Vec<Item>> {
        let earliest = self.now - LONGEST_BACK;
        let since = last.map_or(earliest, |last| last.max(earliest));
        let (meetings, due, chats, mail, open, documents, repeats) = tokio::join!(
            self.meetings(),
            self.tasks("Tasks of theirs that are due", Some(self.now + AHEAD)),
            self.chats(since),
            self.mail(since),
            self.tasks("Other open tasks of theirs", None),
            self.documents(since),
            async {
                if repeating {
                    self.repeats().await
                } else {
                    None
                }
            },
        );
        let parts = [meetings, due, chats, mail, open, repeats, documents];
        ensure!(
            parts.iter().any(Option::is_some),
            "nothing of the owner's could be read"
        );
        let mut seen = HashSet::new();
        Ok(parts
            .into_iter()
            .flatten()
            .flatten()
            .filter(|item| seen.insert(item.source.clone()))
            .collect())
    }

    async fn meetings(&self) -> Option<Vec<Item>> {
        let window = json!({ "start": self.now, "end": self.now + AHEAD });
        let calendar: Calendar = self.ask("ListCalendarEvents", window).await?;
        let declined = |meeting: &Meeting| meeting.my_response.as_deref() == Some("declined");
        let meetings = calendar.events.into_iter().filter(|m| !declined(m));
        Some(
            meetings
                .take(MOST_MEETINGS)
                .map(|meeting| {
                    let mut line = format!(
                        "{} to {}: {}, {} invited",
                        meeting.start_local,
                        meeting.end_local,
                        clean(&meeting.title, LONGEST_NAME),
                        meeting.attendee_count
                    );
                    if let Some(place) = meeting.location {
                        let _ = write!(line, ", at {}", clean(&place, LONGEST_NAME));
                    }
                    if meeting.my_response.as_deref() == Some("needs_action") {
                        line.push_str(", not answered yet");
                    }
                    Item {
                        group: "Their calendar, today and tomorrow",
                        line,
                        source: Source::Event {
                            id: meeting.event_id,
                            occurrence: meeting.recurrence_id,
                        },
                        block: Some("calendar"),
                    }
                })
                .collect(),
        )
    }

    /// The owner's tasks that aren't done: those due before `due`, or all.
    async fn tasks(&self, group: &'static str, due: Option<DateTime<Utc>>) -> Option<Vec<Item>> {
        let property =
            |id: &str, value: Value| json!({ "l": { "pd": id, "et": "TASK", "v": value } });
        let status = |group: &str| property(STATUS_PROPERTY_ID, json!({ "og": group }));
        let unfinished = json!({ "|": [
            status("started"),
            { "|": [status("unstarted"), status("backlog")] },
        ]});
        let mine = property(ASSIGNEES_PROPERTY_ID, json!({ "er": self.owner }));
        let mut wanted = json!({ "&": [mine, unfinished] });
        if let Some(due) = due {
            let due = property(DUE_DATE_PROPERTY_ID, json!({ "dr": { "end": due } }));
            wanted = json!({ "&": [wanted, due] });
        }
        let tasks = self.list(json!({
            "includeTypes": ["document"],
            "df": { "l": { "dst": "task" } },
            "propf": wanted,
            "limit": MOST_TASKS,
        }));
        let tasks = tasks.await?;
        Some(
            tasks
                .into_iter()
                .filter_map(|t| document(t, group))
                .collect(),
        )
    }

    async fn documents(&self, since: DateTime<Utc>) -> Option<Vec<Item>> {
        let documents = self.list(json!({
            "includeTypes": ["document"],
            "df": { "l": { "ua": { "gte": since } } },
            "limit": MOST_DOCUMENTS,
        }));
        let group = "Documents changed lately";
        let documents = documents.await?.into_iter();
        Some(documents.filter_map(|d| document(d, group)).collect())
    }

    async fn mail(&self, since: DateTime<Utc>) -> Option<Vec<Item>> {
        // The tool's preset for important mail drops any other filter, so this
        // spells it out.
        let important = json!({ "&": [
            { "l": { "Importance": true } },
            { "l": { "Shared": "exclude" } },
        ]});
        let mail = self.list(json!({
            "includeTypes": ["email"],
            "ef": { "&": [important, { "l": { "ua": { "gte": since } } }] },
            "limit": MOST_MAIL,
        }));
        let mail = mail.await?.into_iter().filter_map(|mail| {
            let Entity::Email {
                id,
                subject,
                snippet,
                sender_name,
                sender_email,
                is_read,
            } = mail
            else {
                return None;
            };
            let sender = sender_name.or(sender_email).unwrap_or_default();
            let line = format!(
                "{}from {}: {}. {}",
                if is_read { "" } else { "unread, " },
                clean(&sender, LONGEST_NAME),
                clean(&subject.unwrap_or_default(), LONGEST_NAME),
                clean(&snippet.unwrap_or_default(), LONGEST_SNIPPET),
            );
            Some(Item {
                group: "Important mail since the last look",
                line,
                source: Source::Mail(id),
                block: Some("email"),
            })
        });
        Some(mail.collect())
    }

    /// Mail the owner sent under the same subject several times.
    async fn repeats(&self) -> Option<Vec<Item>> {
        let sent = self.list(json!({
            "includeTypes": ["email"],
            "emailView": "sent",
            "ef": { "l": { "ua": { "gte": self.now - REPEATS_BACK } } },
            "limit": MOST_SENT,
        }));
        let mut subjects: BTreeMap<String, (usize, String, String)> = BTreeMap::new();
        for mail in sent.await? {
            if let Entity::Email {
                id,
                subject: Some(subject),
                ..
            } = mail
                && let Some(same) = repeated(&subject)
            {
                let found = subjects.entry(same).or_insert((0, id, subject));
                found.0 += 1;
            }
        }
        let mut repeats: Vec<_> = subjects
            .into_values()
            .filter(|(times, ..)| *times >= REPEATS)
            .collect();
        repeats.sort_by_key(|(times, ..)| std::cmp::Reverse(*times));
        repeats.truncate(MOST_REPEATS);
        let item = |(times, id, subject): (usize, String, String)| Item {
            group: "Mail they wrote again and again in the last 30 days",
            line: format!(
                "{times} conversations like: {}",
                clean(&subject, LONGEST_NAME)
            ),
            source: Source::Mail(id),
            block: Some("email"),
        };
        Some(repeats.into_iter().map(item).collect())
    }

    async fn chats(&self, since: DateTime<Utc>) -> Option<Vec<Item>> {
        let channels = self.list(json!({
            "includeTypes": ["channel"],
            "limit": MOST_CHATS,
        }));
        let read = channels.await?.into_iter().map(|channel| async move {
            let Entity::Channel { id, name } = channel else {
                return None;
            };
            let latest = self.messages(&id, 3).await?;
            if latest.last().is_none_or(|last| last.created_at < since) {
                return None;
            }
            let mut line =
                name.map_or_else(|| "a chat".to_owned(), |name| clean(&name, LONGEST_NAME));
            for message in &latest {
                let _ = write!(
                    line,
                    "; {}: {}",
                    clean(message.sender(self.owner), LONGEST_NAME),
                    clean(&message.content, LONGEST_SNIPPET)
                );
            }
            Some(Item {
                group: "Chats with new messages, the latest last",
                line,
                source: Source::Channel(id),
                block: Some("channel"),
            })
        });
        let chats = futures::future::join_all(read).await;
        Some(chats.into_iter().flatten().collect())
    }

    /// The `most` latest messages people wrote in `channel`, the latest last.
    async fn messages(&self, channel: &str, most: usize) -> Option<Vec<Message>> {
        let asked = json!({
            "channelId": channel,
            "windowType": "latest",
            "limit": most * 2,
            "maxCharsPerMessage": LONGEST_MESSAGE,
        });
        let channel: Channel = self.ask("ReadChannelMessages", asked).await?;
        let mut messages = channel.messages;
        messages.retain(Message::counts);
        messages.sort_by_key(|message| message.created_at);
        Some(messages.split_off(messages.len().saturating_sub(most)))
    }

    /// The `most` latest items `signals` are about that can be read.
    pub(super) async fn events(&self, signals: &[Signal], most: usize) -> Vec<Item> {
        let mut signals: Vec<&Signal> = signals.iter().collect();
        signals.sort_by_key(|signal| std::cmp::Reverse(signal.at));
        let mut items: Vec<Item> = Vec::new();
        for signal in signals {
            if items.len() == most {
                break;
            }
            if let Some(item) = self.event(signal).await
                && items.iter().all(|other| other.source != item.source)
            {
                items.push(item);
            }
        }
        items
    }

    async fn event(&self, signal: &Signal) -> Option<Item> {
        let id = signal.entity_id.clone();
        let (source, block) = match signal.entity_type.as_str() {
            "email_thread" => (Source::Mail(id), "email"),
            "channel" => (Source::Channel(id), "channel"),
            "initiative" => (Source::Initiative(id), "initiative"),
            "calendar_event" => {
                let occurrence = None;
                (Source::Event { id, occurrence }, "calendar")
            }
            "document" => {
                let found = self.list(json!({
                    "includeTypes": ["document"],
                    "df": { "l": { "id": id } },
                    "limit": 1,
                }));
                let mut item = document(found.await?.into_iter().next()?, "")?;
                item.line = format!("{}: {}", happened(signal.kind), item.line);
                return Some(item);
            }
            _ => return None,
        };
        Some(Item {
            group: "",
            line: happened(signal.kind).to_owned(),
            source,
            block: Some(block),
        })
    }

    /// The text of `items` within about `room` tokens, each under its number.
    /// What short ones leave goes to the longer. `None` when none can be read.
    pub(super) async fn open(&self, items: &[Item], room: u64) -> Option<String> {
        let texts = items.iter().map(|item| self.text(&item.source));
        let texts = futures::future::join_all(texts).await;
        if texts.iter().all(Option::is_none) {
            return None;
        }
        let mut written: Vec<String> = Vec::new();
        for (at, (item, text)) in items.iter().zip(texts).enumerate() {
            let text = text.as_deref().unwrap_or("It could not be read.");
            written.push(format!("[{}] {}\n{text}", at + 1, item.line));
        }
        let mut shortest: Vec<&mut String> = written.iter_mut().collect();
        shortest.sort_by_key(|text| estimated(text));
        let (mut room, mut left) = (room, items.len() as u64);
        for text in shortest {
            let kept = cut(text, room / left).len();
            text.truncate(kept);
            room = room.saturating_sub(estimated(text));
            left -= 1;
        }
        Some(written.join("\n\n") + "\n")
    }

    async fn text(&self, source: &Source) -> Option<String> {
        match source {
            Source::Mail(id) => self.mail_text(id).await,
            Source::Channel(id) => {
                let messages = self.messages(id, MOST_MESSAGES).await?;
                let lines = messages.iter().map(|message| {
                    let sender = clean(message.sender(self.owner), LONGEST_NAME);
                    said(
                        &message.created_at.format("%Y-%m-%d %H:%M UTC").to_string(),
                        &sender,
                        &message.content,
                    )
                });
                Some(newest_first(lines.collect()))
            }
            Source::Document(id) => {
                let (content, comments) = tokio::join!(
                    self.reads.read("ReadContent", json!({ "documentId": id })),
                    self.comments("document", id),
                );
                let content = content.and_then(|read| document_text(read.get("content")?));
                // Comments first: the end is cut when it is too long.
                let parts = [comments, content];
                let parts: Vec<String> = parts.into_iter().flatten().collect();
                (!parts.is_empty()).then(|| parts.join("\n"))
            }
            Source::Initiative(id) => self.comments("initiative", id).await,
            Source::Event { id, occurrence } => {
                let asked = json!({ "eventId": id, "occurrenceKey": occurrence });
                let event = self.reads.read("ReadCalendarEvent", asked).await?;
                let field = |key: &str| event.get(key)?.as_str();
                let mut text = String::new();
                for (name, key) in [
                    ("Title", "title"),
                    ("Starts", "startLocal"),
                    ("Ends", "endLocal"),
                    ("Place", "location"),
                    ("Organised by", "organizerName"),
                    ("Notes", "description"),
                ] {
                    if let Some(value) = field(key) {
                        let _ = writeln!(text, "{name}: {}", clean(value, LONGEST_MESSAGE));
                    }
                }
                Some(text)
            }
        }
    }

    async fn mail_text(&self, id: &str) -> Option<String> {
        #[derive(Deserialize)]
        struct Thread {
            messages: Vec<Letter>,
        }
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Letter {
            subject: Option<String>,
            from: Option<Contact>,
            body_parsed: Option<String>,
            date: Option<String>,
        }
        #[derive(Deserialize)]
        struct Contact {
            email: String,
            name: Option<String>,
        }
        let asked = json!({ "threadId": id, "limit": 30 });
        let mut thread: Thread = self.ask("GetThread", asked).await?;
        thread
            .messages
            .sort_by(|one, other| one.date.cmp(&other.date));
        let subject = thread.messages.first().and_then(|m| m.subject.clone());
        let letters = thread.messages.into_iter().map(|letter| {
            let from = letter.from.map_or_else(String::new, |from| {
                let name = from.name.unwrap_or_default();
                clean(&format!("{name} ({})", from.email), LONGEST_NAME)
            });
            said(
                &letter.date.unwrap_or_default(),
                &from,
                &letter.body_parsed.unwrap_or_default(),
            )
        });
        let subject = clean(&subject.unwrap_or_default(), LONGEST_NAME);
        Some(format!("{subject}\n{}", newest_first(letters.collect())))
    }

    /// What people still discuss about an item.
    async fn comments(&self, kind: &str, id: &str) -> Option<String> {
        #[derive(Deserialize)]
        struct Discussion {
            threads: Vec<Thread>,
        }
        #[derive(Deserialize)]
        struct Thread {
            resolved: bool,
            comments: Vec<Comment>,
        }
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Comment {
            author: String,
            author_name: Option<String>,
            content: Option<String>,
            created_at: DateTime<Utc>,
        }
        let asked = json!({ "entityType": kind, "entityId": id });
        let discussion: Discussion = self.ask("ReadDiscussion", asked).await?;
        let threads = discussion.threads.into_iter().filter(|t| !t.resolved);
        let mut comments: Vec<Comment> = threads.flat_map(|t| t.comments).collect();
        comments.sort_by_key(|comment| comment.created_at);
        let lines: Vec<String> = comments
            .into_iter()
            .filter_map(|comment| {
                let at = comment.created_at.format("%Y-%m-%d %H:%M UTC").to_string();
                let author = comment.author_name.unwrap_or(comment.author);
                let author = clean(&author, LONGEST_NAME);
                Some(said(&at, &author, &comment.content?))
            })
            .collect();
        (!lines.is_empty()).then(|| format!("Comments: {}", newest_first(lines)))
    }
}

fn said(at: &str, who: &str, what: &str) -> String {
    format!("{at}, {who}: {}", clean(what, LONGEST_MESSAGE))
}

/// The latest of `lines`, which come in the order they were said, turned round:
/// what is too long is cut at its end.
fn newest_first(lines: Vec<String>) -> String {
    let latest: Vec<String> = lines.into_iter().rev().take(MOST_MESSAGES).collect();
    format!("(the newest first)\n{}", latest.join("\n"))
}

/// The words of a document's content, whatever shape it is read in.
fn document_text(content: &Value) -> Option<String> {
    /// The longest text worth cleaning: far more than is ever shown.
    const LONGEST: usize = 12_000;
    fn words(value: &Value, text: &mut String) {
        if text.len() > LONGEST {
            return;
        }
        match value {
            Value::Object(fields) => {
                for (key, value) in fields {
                    match value.as_str() {
                        // Ids, kinds and addresses say nothing.
                        Some(said) if matches!(key.as_str(), "content" | "text") => {
                            text.push_str(said);
                            text.push(' ');
                        }
                        Some(_) => {}
                        None => words(value, text),
                    }
                }
            }
            Value::Array(values) => values.iter().for_each(|value| words(value, text)),
            _ => {}
        }
    }
    let mut text = content
        .get("text")
        .and_then(Value::as_str)
        .map(|text| text.chars().take(LONGEST).collect())
        .unwrap_or_default();
    if let Some(nodes) = content.get("markdown") {
        words(nodes, &mut text);
    }
    (!text.trim().is_empty()).then(|| format!("Text: {}", clean(&text, LONGEST)))
}

/// What a listed document is called and shown as.
fn document(entity: Entity, group: &'static str) -> Option<Item> {
    let Entity::Document {
        id,
        name,
        file_type,
        sub_type,
    } = entity
    else {
        return None;
    };
    let block = match (sub_type.as_deref(), file_type.as_deref()) {
        (Some("task"), _) => Some("task"),
        (Some("snippet"), _) => Some("snippet"),
        (Some("skill"), _) => Some("skill"),
        // A project's description is shown with the project.
        (Some(_), _) => return None,
        (None, None | Some("md")) => Some("md"),
        (None, Some("pdf")) => Some("pdf"),
        (None, Some("canvas")) => Some("canvas"),
        (None, Some(_)) => None,
    };
    Some(Item {
        group,
        line: clean(&name, LONGEST_NAME),
        source: Source::Document(id),
        block,
    })
}

/// What a subject says without what changes from time to time: who answered,
/// numbers and dates. `None` when too little is left to compare.
fn repeated(subject: &str) -> Option<String> {
    let mut subject = subject.trim().to_lowercase();
    // An answer to somebody else's mail isn't the owner's own work.
    if ["re:", "fw:", "fwd:", "ответ:"]
        .iter()
        .any(|p| subject.starts_with(p))
    {
        return None;
    }
    subject.retain(|c| c.is_alphabetic() || c.is_whitespace());
    let words: Vec<&str> = subject.split_whitespace().collect();
    (!words.is_empty()).then(|| words.join(" "))
}

/// The first of `items` that fit in about `room` tokens, and the list of them
/// with the numbers they are called by.
pub(super) fn listed(mut items: Vec<Item>, room: u64) -> (Vec<Item>, String) {
    let mut list = String::new();
    let mut group = "";
    let mut fitting = 0;
    for item in &items {
        let mut line = String::new();
        if item.group != group {
            let _ = writeln!(line, "{}:", item.group);
        }
        let _ = writeln!(line, "[{}] {}", fitting + 1, item.line);
        if estimated(&list) + estimated(&line) > room {
            break;
        }
        group = item.group;
        list.push_str(&line);
        fitting += 1;
    }
    items.truncate(fitting);
    (items, list)
}
