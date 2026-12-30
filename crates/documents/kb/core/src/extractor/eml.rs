//! Headers and body of an RFC 5322 `.eml` message.

use email_utils::mime::{mime_is_cheap_to_parse, part_text};
use mailparse::{DispositionType, MailHeaderMap as _, ParsedMail};

use super::{remove_nul, strip_html_tags};
use crate::models::{CreateKbRecordCommand, EmlParsedHeaders};

const MAX_PARTS: usize = 1000;

/// Headers that tell a message apart from text sent on its own.
const MESSAGE_HEADERS: [&str; 7] = [
    "From",
    "To",
    "Subject",
    "Date",
    "Message-ID",
    "Content-Type",
    "MIME-Version",
];

/// Parse a message into structured headers and its plain and HTML body, with
/// every transfer encoding, charset and encoded header undone. Text without
/// message headers, or one too costly to parse, is the body as it is.
pub(super) fn parse_eml(raw: &[u8], cmd: &CreateKbRecordCommand) -> EmlParsedHeaders {
    let mail = mime_is_cheap_to_parse(raw)
        .then(|| mailparse::parse_mail(raw).ok())
        .flatten()
        .filter(|mail| {
            MESSAGE_HEADERS
                .iter()
                .any(|name| mail.headers.get_first_header(name).is_some())
        });
    let header = |name: &str| {
        mail.as_ref()
            .and_then(|mail| mail.headers.get_first_value(name))
            .map(|value| remove_nul(value).trim().to_string())
            .filter(|value| !value.is_empty())
    };
    let (body_text, body_html) = match &mail {
        Some(mail) => read_body(mail),
        None => (String::from_utf8_lossy(raw).into_owned(), None),
    };
    let body_text = if body_text.trim().is_empty() {
        cmd.content.clone().unwrap_or_default()
    } else {
        body_text
    };

    EmlParsedHeaders {
        subject: header("Subject").or_else(|| cmd.subject.clone()),
        from: header("From").or_else(|| cmd.from.clone()),
        to: header("To").or_else(|| cmd.to.clone()),
        date: header("Date"),
        message_id: header("Message-ID"),
        body_text: remove_nul(body_text),
        body_html: body_html.map(remove_nul),
    }
}

/// The first plain and the first HTML part that are not attachments, or the
/// first text of another kind.
fn read_body(mail: &ParsedMail<'_>) -> (String, Option<String>) {
    let mut plain = None;
    let mut html = None;
    let mut other = None;
    for part in mail.parts().take(MAX_PARTS) {
        let disposition = part.get_content_disposition();
        if disposition.disposition == DispositionType::Attachment
            || disposition.params.contains_key("filename")
        {
            continue;
        }
        let body = match part.ctype.mimetype.as_str() {
            "text/plain" => &mut plain,
            "text/html" => &mut html,
            kind if kind.starts_with("text") => &mut other,
            _ => continue,
        };
        if body.is_none() {
            *body = Some(part_text(part).replace("\r\n", "\n").trim().to_string());
        }
    }
    let text = plain
        .filter(|text| !text.is_empty())
        .or_else(|| html.as_deref().map(strip_html_tags))
        .or(other)
        .unwrap_or_default();
    (text, html)
}
