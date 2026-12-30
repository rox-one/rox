//! Text of a PDF whose fonts spell their text as it is.
//!
//! An embedded font numbers its glyphs itself, so its text can only be read
//! through the font. That takes a full PDF parser, which a small hostile file
//! can make use any amount of memory: the web app does it in the browser of the
//! person who uploads the file and sends the text along.

use std::{borrow::Cow, io::Read as _};

use encoding_rs::WINDOWS_1252;
use flate2::read::ZlibDecoder;

use crate::models::MAX_KB_PAYLOAD_BYTES;

/// Parts of a PDF that say its text is written in the codes of a font, or is
/// encrypted.
const ENCODED_TEXT_MARKERS: [&[u8]; 6] = [
    b"/FontFile",
    b"/ToUnicode",
    b"/Type0",
    b"/Type3",
    b"/Differences",
    b"/Encrypt",
];

fn has_encoded_text(bytes: &[u8]) -> bool {
    bytes.split(|byte| *byte == b'/').skip(1).any(|name| {
        ENCODED_TEXT_MARKERS
            .iter()
            .any(|marker| name.starts_with(&marker[1..]))
    })
}

/// The words of a PDF, or nothing when they cannot be told from the codes of a
/// font: such a file is found by its name.
pub(super) fn pdf_text(bytes: &[u8]) -> String {
    if has_encoded_text(bytes) {
        return String::new();
    }
    let Some(streams) = read_streams(bytes) else {
        return String::new();
    };
    if streams.iter().any(|stream| has_encoded_text(stream)) {
        return String::new();
    }

    let mut literals = Vec::new();
    // Zero bytes are pixels.
    for stream in streams.iter().filter(|stream| !stream.contains(&0)) {
        // A font that names no encoding of its own has the one of Windows.
        let text = match std::str::from_utf8(stream) {
            Ok(text) => Cow::Borrowed(text),
            Err(_) => WINDOWS_1252.decode_without_bom_handling(stream).0,
        };
        push_literals(&text, &mut literals);
    }
    if literals.is_empty()
        && let Ok(text) = std::str::from_utf8(bytes)
    {
        push_literals(text, &mut literals);
    }
    literals.join(" ")
}

/// The streams of a PDF, decompressed if they can be. `None` past the limit: a
/// font could be named in the part that is not read.
fn read_streams(bytes: &[u8]) -> Option<Vec<Vec<u8>>> {
    let mut streams = Vec::new();
    let mut left = MAX_KB_PAYLOAD_BYTES;
    let mut pos = 0usize;
    while let Some(found) = bytes[pos..].windows(6).position(|w| w == b"stream") {
        let mut start = pos + found + 6;
        if bytes.get(start) == Some(&b'\r') {
            start += 1;
        }
        if bytes.get(start) == Some(&b'\n') {
            start += 1;
        }
        let Some(len) = bytes[start..].windows(9).position(|w| w == b"endstream") else {
            break;
        };
        let raw = &bytes[start..start + len];
        // The decoder stops at the end of its data, before the line break.
        let mut decoded = Vec::new();
        let read = ZlibDecoder::new(raw)
            .take(left as u64)
            .read_to_end(&mut decoded);
        // A stream that breaks off was work too.
        left = left.checked_sub(decoded.len()).filter(|left| *left > 0)?;
        streams.push(if read.is_ok() { decoded } else { raw.to_vec() });
        pos = start + len + 9;
    }
    Some(streams)
}

/// Collects the text a content stream shows: `BT (text) Tj [(te) -9 (xt)] TJ ET`.
fn push_literals(content: &str, literals: &mut Vec<String>) {
    /// Pieces moved further apart than this, in thousandths of the font size,
    /// are words.
    const WORD_GAP: f32 = -200.0;

    let mut in_text = false;
    let mut in_array = false;
    // Parentheses inside a string need no escape when they come in pairs.
    let mut depth = 0usize;
    // The operator or number being read.
    let mut token = String::new();
    let mut shown = String::new();

    let mut chars = content.chars().peekable();
    while let Some(ch) = chars.next() {
        if depth == 0 {
            if !ch.is_whitespace() && !matches!(ch, '(' | '[' | ']' | '<' | '/') {
                token.push(ch);
                continue;
            }
            match token.as_str() {
                "BT" => in_text = true,
                "ET" => in_text = false,
                gap if in_array && gap.parse().is_ok_and(|gap: f32| gap < WORD_GAP) => {
                    shown.push(' ');
                }
                _ => {}
            }
            token.clear();
            match ch {
                '(' => depth = usize::from(in_text),
                '[' => in_array = true,
                ']' => {
                    in_array = false;
                    push_shown(&mut shown, literals);
                }
                _ => {}
            }
            continue;
        }
        match ch {
            '\\' => match chars.next() {
                Some('n') => shown.push('\n'),
                Some('r') => shown.push('\r'),
                Some('t') => shown.push('\t'),
                // The string goes on in the next line.
                Some('\n') | None => {}
                Some(first) => match first.to_digit(8) {
                    Some(mut code) => {
                        for _ in 0..2 {
                            let Some(digit) = chars.peek().and_then(|next| next.to_digit(8)) else {
                                break;
                            };
                            code = code * 8 + digit;
                            chars.next();
                        }
                        let byte = [(code & 0xff) as u8];
                        let letter = WINDOWS_1252.decode_without_bom_handling(&byte).0;
                        shown.extend(letter.chars().filter(|letter| !letter.is_control()));
                    }
                    None => shown.push(first),
                },
            },
            ')' if depth == 1 => {
                depth = 0;
                if !in_array {
                    push_shown(&mut shown, literals);
                }
            }
            other => {
                match other {
                    '(' => depth += 1,
                    ')' => depth -= 1,
                    _ => {}
                }
                if !other.is_control() {
                    shown.push(other);
                }
            }
        }
    }
}

fn push_shown(shown: &mut String, literals: &mut Vec<String>) {
    let text = shown.trim();
    if text.chars().any(char::is_alphanumeric) {
        literals.push(text.to_string());
    }
    shown.clear();
}
