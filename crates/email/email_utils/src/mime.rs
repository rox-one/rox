//! Reading the source of a mail message with every transfer encoding, charset
//! and encoded header undone.

use mailparse::{ParsedMail, body::Body, parse_header};

#[cfg(test)]
mod test;

/// What mailparse may spend on one message, in characters stepped over.
const MAX_STEPS: usize = 50_000_000;

/// Whether mailparse can decode the encoded words of `text` without stalling
/// the worker: it reads a line from its start for every `=?` and for every
/// `?=` that could end the word.
pub fn header_decoding_is_cheap(text: &[u8]) -> bool {
    text.split(|byte| *byte == b'\n')
        .map(decoding_steps)
        .fold(0, usize::saturating_add)
        <= MAX_STEPS
}

fn decoding_steps(line: &[u8]) -> usize {
    if !line.is_ascii() {
        // mailparse looks for the characters around a word at byte offsets, so
        // any of these words may take it the longest. Latin-1 doubles in size.
        let count = |marker: &[u8]| line.windows(2).filter(|pair| *pair == marker).count();
        return (2 * line.len())
            .saturating_mul(count(b"=?"))
            .saturating_mul(count(b"?=") + 1);
    }
    // The colon ends the name of the header: its value starts there.
    let is_boundary = |at: Option<usize>| {
        at.and_then(|at| line.get(at)).is_none_or(|byte| {
            char::from(*byte).is_whitespace()
                || matches!(byte, b'"' | b'(' | b')' | b'<' | b'>' | b',' | b':')
        })
    };
    let mut steps = 0usize;
    // Steps to the end of a word that starts here. Without an end the search
    // reads the rest of the line.
    let mut to_end = line.len();
    let mut to_end_after_next = to_end;
    for at in (0..line.len().saturating_sub(1)).rev() {
        let before = to_end;
        match &line[at..at + 2] {
            b"?=" => {
                let further = if is_boundary(Some(at + 2)) { 0 } else { to_end };
                to_end = at.saturating_add(further);
            }
            b"=?" => {
                steps = steps.saturating_add(at);
                if is_boundary(at.checked_sub(1)) {
                    // The `?=` of `=?=` is no end of its own word.
                    steps = steps.saturating_add(to_end_after_next);
                }
            }
            _ => {}
        }
        to_end_after_next = before;
    }
    steps
}

/// Whether the parameters of every part are few enough. mailparse compares
/// those written in pieces (`name*0*=`) with each other and copies the value of
/// the first to all. For every multipart it compares the boundary with the rest
/// of the message at each `-`, once more for each multipart around it.
fn parameters_are_cheap(raw_mime: &[u8]) -> bool {
    /// The squares of the lengths together: one header of 14 KB, or 1,000
    /// parts with 440 bytes each.
    const MAX_SQUARES: usize = 200_000_000;
    /// A few seconds: 25 MB with a `-` in every 20 bytes and 300 multiparts.
    const MAX_BOUNDARY_COST: usize = 200_000_000_000;
    /// What finding a `-` costs, in bytes compared.
    const DASH_COST: usize = 500;
    let mut squares = 0usize;
    let mut boundary_cost = 0usize;
    let dashes = raw_mime.iter().filter(|byte| **byte == b'-').count();
    let mut line_start = 0;
    for line in raw_mime.split_inclusive(|byte| *byte == b'\n') {
        let has_parameters = ["content-type:", "content-disposition:"]
            .iter()
            .any(|name| {
                line.get(..name.len())
                    .is_some_and(|start| start.eq_ignore_ascii_case(name.as_bytes()))
            });
        if has_parameters && let Ok((header, _)) = parse_header(&raw_mime[line_start..]) {
            // Encoded words can hide parameters.
            let value = header.get_value();
            let len = value.len();
            squares = squares.saturating_add(len.saturating_mul(len));
            if value.to_ascii_lowercase().contains("boundary") {
                boundary_cost =
                    boundary_cost.saturating_add(dashes.saturating_mul(DASH_COST + len));
            }
        }
        line_start += line.len();
    }
    squares <= MAX_SQUARES && boundary_cost <= MAX_BOUNDARY_COST
}

/// Whether no header is folded into so many lines that decoding it takes
/// hundreds of megabytes. An indented body of that many lines counts too.
fn folding_is_cheap(raw_mime: &[u8]) -> bool {
    const MAX_FOLDED_LINES: usize = 1_000_000;
    raw_mime
        .split(|byte| *byte == b'\n')
        .scan(0usize, |folded, line| {
            let continues = matches!(line.first(), Some(b' ' | b'\t'));
            *folded = if continues { *folded + 1 } else { 0 };
            Some(*folded)
        })
        .all(|folded| folded <= MAX_FOLDED_LINES)
}

/// Whether mailparse can parse `raw_mime` within reasonable time and memory. It
/// builds the whole tree before a caller can count its parts.
pub fn mime_is_cheap_to_parse(raw_mime: &[u8]) -> bool {
    const MAX_DELIMITER_LINES: usize = 10_000;
    let delimiter_lines = raw_mime
        .split(|byte| *byte == b'\n')
        .filter(|line| line.starts_with(b"--"))
        .count();
    delimiter_lines <= MAX_DELIMITER_LINES
        && folding_is_cheap(raw_mime)
        && header_decoding_is_cheap(raw_mime)
        && parameters_are_cheap(raw_mime)
}

/// The text of a part. A body sent without a transfer encoding is read as UTF-8
/// whenever it is that, whichever charset the part names: a message that came
/// as a string is UTF-8 already. A body whose encoding is broken is kept as it
/// was sent.
pub fn part_text(part: &ParsedMail<'_>) -> String {
    let utf8 = |bytes: &[u8]| String::from_utf8_lossy(bytes).into_owned();
    let names_charset = part
        .ctype
        .params
        .get("charset")
        .is_some_and(|charset| !charset.eq_ignore_ascii_case("us-ascii"));
    match part.get_body_encoded() {
        Body::Base64(body) | Body::QuotedPrintable(body) => match body.get_decoded() {
            Ok(bytes) if names_charset || std::str::from_utf8(&bytes).is_err() => body
                .get_decoded_as_string()
                .unwrap_or_else(|_| utf8(&bytes)),
            Ok(bytes) => utf8(&bytes),
            Err(_) => utf8(body.get_raw()),
        },
        Body::SevenBit(body) | Body::EightBit(body) => {
            let raw = body.get_raw();
            match std::str::from_utf8(raw) {
                Ok(text) if !raw.is_ascii() => text.to_owned(),
                _ => body.get_as_string().unwrap_or_else(|_| utf8(raw)),
            }
        }
        Body::Binary(body) => match std::str::from_utf8(body.get_raw()) {
            Ok(text) => text.to_owned(),
            Err(_) => body
                .get_as_string()
                .unwrap_or_else(|_| utf8(body.get_raw())),
        },
    }
}
