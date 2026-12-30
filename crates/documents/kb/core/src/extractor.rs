//! Synchronous clean-room text, metadata, MIME, `.eml`, and `@link` extraction.

mod eml;
mod pdf;
#[cfg(test)]
mod test;

use std::{
    collections::HashSet,
    sync::{Arc, LazyLock},
};

use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64_STANDARD};
use encoding_rs::Encoding;
use sha2::{Digest, Sha256};
use tokio::sync::Semaphore;
use tracing::Instrument as _;

use super::models::{
    CaptureSource, CreateKbRecordCommand, ExtractedPayload, KB_URI_PREFIX, KbError,
    MAX_KB_BASE64_LEN, MAX_KB_PAYLOAD_BYTES,
};
use eml::parse_eml;
use pdf::pdf_text;

const MAX_SNIPPET_CHARS: usize = 240;

/// Files read at the same time in one process. Reading one can take seconds.
static READERS: LazyLock<Arc<Semaphore>> = LazyLock::new(|| Arc::new(Semaphore::new(2)));

/// Runs [`extract_payload`] on Tokio's blocking pool, so a large file does not
/// hold up the requests waiting for the same worker.
pub async fn extract_payload_off_worker(
    cmd: CreateKbRecordCommand,
) -> Result<(CreateKbRecordCommand, ExtractedPayload), KbError> {
    // Without the reason: a panic can quote the file.
    let stopped = || KbError::Internal(anyhow::anyhow!("kb file reader stopped"));
    let permit = Arc::clone(&READERS)
        .acquire_owned()
        .instrument(tracing::info_span!("kb.wait_for_reader"))
        .await
        .map_err(|_| stopped())?;
    let span = tracing::info_span!("kb.extract_payload");
    tokio::task::spawn_blocking(move || {
        // Held by the work: a caller that stops waiting does not stop it.
        let _permit = permit;
        span.in_scope(|| extract_payload(&cmd).map(|extracted| (cmd, extracted)))
    })
    .await
    .map_err(|_| stopped())?
}

/// PostgreSQL text cannot hold U+0000.
pub(crate) fn remove_nul(mut text: String) -> String {
    text.retain(|c| c != '\0');
    text
}

/// The text of a file. A byte order mark names the encoding, anything else is
/// read as UTF-8. Zero bytes in a file that is not valid UTF-8 mean it is not
/// text.
fn decode_text(bytes: &[u8]) -> String {
    if let Some((encoding, _)) = Encoding::for_bom(bytes) {
        return encoding.decode_with_bom_removal(bytes).0.into_owned();
    }
    match std::str::from_utf8(bytes) {
        Ok(text) => text.to_owned(),
        Err(_) if bytes.contains(&0) => String::new(),
        Err(_) => String::from_utf8_lossy(bytes).into_owned(),
    }
}

/// Resolve canonical MIME content type from normalized file extension and magic bytes.
pub fn infer_mime_type(file_type: &str, bytes: &[u8]) -> String {
    if bytes.starts_with(b"%PDF-") {
        return "application/pdf".to_string();
    }
    if bytes.len() >= 8 && bytes[..8] == [137, 80, 78, 71, 13, 10, 26, 10] {
        return "image/png".to_string();
    }
    if bytes.len() >= 3 && bytes[..3] == [0xFF, 0xD8, 0xFF] {
        return "image/jpeg".to_string();
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return "image/gif".to_string();
    }
    if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return "image/webp".to_string();
    }

    match file_type
        .trim()
        .trim_start_matches('.')
        .to_ascii_lowercase()
        .as_str()
    {
        "pdf" => "application/pdf".to_string(),
        "png" => "image/png".to_string(),
        "jpg" | "jpeg" => "image/jpeg".to_string(),
        "webp" => "image/webp".to_string(),
        "gif" => "image/gif".to_string(),
        "svg" => "image/svg+xml".to_string(),
        "md" | "markdown" => "text/markdown; charset=utf-8".to_string(),
        "html" | "htm" => "text/html; charset=utf-8".to_string(),
        "eml" => "message/rfc822".to_string(),
        "txt" => "text/plain; charset=utf-8".to_string(),
        "json" => "application/json".to_string(),
        "csv" => "text/csv; charset=utf-8".to_string(),
        _ => "application/octet-stream".to_string(),
    }
}

/// Extract plain text, raw bytes, MIME type, SHA-256, byte size, structured metadata,
/// and `@links` from a KB record capture command.
pub fn extract_payload(cmd: &CreateKbRecordCommand) -> Result<ExtractedPayload, KbError> {
    let raw_bytes = decode_raw_bytes(cmd)?;
    let (file_type, inferred_title) = resolve_file_type_and_title(cmd);

    let mut source_meta = serde_json::Map::new();
    let mut extracted_text = String::new();
    // HTML found inside the file, read for mentions before its tags go.
    let mut inner_html = None;
    let mut resolved_title = inferred_title;

    match file_type.as_str() {
        "eml" => {
            let source = cmd.raw_eml.as_deref().or(cmd.content.as_deref());
            let parsed = parse_eml(source.map_or(raw_bytes.as_slice(), str::as_bytes), cmd);
            if resolved_title.is_empty() {
                resolved_title = parsed
                    .subject
                    .clone()
                    .unwrap_or_else(|| "forwarded-message.eml".to_string());
            }
            let mut combined = Vec::new();
            if let Some(subj) = &parsed.subject {
                combined.push(format!("Subject: {subj}"));
            }
            if let Some(from) = &parsed.from {
                combined.push(format!("From: {from}"));
            }
            if let Some(to) = &parsed.to {
                combined.push(format!("To: {to}"));
            }
            if !parsed.body_text.is_empty() {
                combined.push(parsed.body_text.clone());
            }
            extracted_text = combined.join("\n");
            if let Ok(val) = serde_json::to_value(&parsed) {
                source_meta.insert("eml".to_string(), val);
            }
            inner_html = parsed.body_html;
        }
        "pdf" => {
            extracted_text = match cmd.content.as_deref().map(str::trim) {
                Some(content) if !content.is_empty() => content.to_string(),
                _ => pdf_text(&raw_bytes),
            };
        }
        "png" => {
            if let Some((width, height)) = parse_png_dimensions(&raw_bytes) {
                source_meta.insert("width".to_string(), serde_json::json!(width));
                source_meta.insert("height".to_string(), serde_json::json!(height));
                extracted_text = format!(
                    "{resolved_title} png image {width}x{height} {}",
                    cmd.content.as_deref().unwrap_or("")
                )
                .trim()
                .to_string();
            } else {
                extracted_text = cmd
                    .content
                    .as_deref()
                    .unwrap_or(&resolved_title)
                    .to_string();
            }
        }
        "jpg" | "jpeg" | "webp" | "gif" => {
            extracted_text = format!(
                "{resolved_title} {file_type} image {}",
                cmd.content.as_deref().unwrap_or("")
            )
            .trim()
            .to_string();
        }
        _ => {
            if let Some(html) = &cmd.html {
                let plain = strip_html_tags(html);
                if let Some(content) = &cmd.content {
                    extracted_text = if content.trim().is_empty() {
                        plain
                    } else {
                        format!("{content}\n{plain}")
                    };
                } else {
                    extracted_text = plain;
                }
            } else if let Some(content) = &cmd.content {
                extracted_text = content.clone();
            } else if !raw_bytes.is_empty() {
                extracted_text = decode_text(&raw_bytes);
                if file_type == "html" {
                    let page = std::mem::take(&mut extracted_text);
                    extracted_text = strip_html_tags(&page);
                    inner_html = Some(page);
                }
            }
        }
    }

    if resolved_title.trim().is_empty() && cmd.document_id.is_none() {
        resolved_title = match cmd.capture_source {
            Some(CaptureSource::QuickCapture) => "quick-note.md".to_string(),
            Some(CaptureSource::WebClipper) => "clipped-page.md".to_string(),
            Some(CaptureSource::MailForward) => "forwarded-email.eml".to_string(),
            _ if file_type.is_empty() => "untitled".to_string(),
            _ => format!("untitled.{file_type}"),
        };
    }

    let resolved_title = remove_nul(resolved_title);
    let extracted_text = remove_nul(extracted_text);

    if let Some(url) = &cmd.source_url {
        source_meta.insert("sourceUrl".to_string(), serde_json::json!(url));
    }

    let persisted_bytes: Vec<u8> = if !raw_bytes.is_empty() {
        raw_bytes
    } else if cmd.document_id.is_none() && !extracted_text.is_empty() {
        extracted_text.as_bytes().to_vec()
    } else {
        Vec::new()
    };

    let digest_input: &[u8] = if !persisted_bytes.is_empty() {
        &persisted_bytes
    } else {
        extracted_text.as_bytes()
    };
    let byte_size = digest_input.len() as i64;
    let content_sha256 = sha256_hex(digest_input);
    let mime_type = infer_mime_type(&file_type, &persisted_bytes);
    source_meta.insert("mimeType".to_string(), serde_json::json!(&mime_type));
    let snippet = build_snippet(&extracted_text);

    // Extract mentions from raw inputs before HTML stripping removes `<m-document-mention>` tags.
    let mut mentioned_document_ids = Vec::new();
    let mut seen_mentions = HashSet::new();
    for src in [
        cmd.html.as_deref(),
        cmd.content.as_deref(),
        cmd.raw_eml.as_deref(),
        inner_html.as_deref(),
        Some(extracted_text.as_str()),
    ]
    .into_iter()
    .flatten()
    {
        for id in extract_document_mentions(src) {
            if !id.contains('\0') && seen_mentions.insert(id.clone()) {
                mentioned_document_ids.push(id);
            }
        }
    }

    Ok(ExtractedPayload {
        name: resolved_title,
        file_type,
        mime_type,
        raw_bytes: persisted_bytes,
        content_location: None,
        uploaded: false,
        extracted_text,
        snippet,
        content_sha256,
        byte_size,
        source_meta: serde_json::Value::Object(source_meta),
        mentioned_document_ids,
    })
}

fn validate_text_payload_limits(cmd: &CreateKbRecordCommand) -> Result<(), KbError> {
    for (field, value) in [
        ("rawEml", cmd.raw_eml.as_deref()),
        ("content", cmd.content.as_deref()),
        ("html", cmd.html.as_deref()),
    ] {
        if let Some(s) = value
            && s.len() > MAX_KB_PAYLOAD_BYTES
        {
            return Err(KbError::BadRequest(format!(
                "{field} exceeds {MAX_KB_PAYLOAD_BYTES} bytes limit"
            )));
        }
    }
    Ok(())
}

fn decode_raw_bytes(cmd: &CreateKbRecordCommand) -> Result<Vec<u8>, KbError> {
    validate_text_payload_limits(cmd)?;

    if let Some(b64) = &cmd.content_base64 {
        if b64.len() > MAX_KB_BASE64_LEN {
            return Err(KbError::BadRequest(format!(
                "contentBase64 exceeds {MAX_KB_BASE64_LEN} chars limit"
            )));
        }
        let cleaned: String = b64.chars().filter(|c| !c.is_whitespace()).collect();
        let decoded = BASE64_STANDARD
            .decode(cleaned.as_bytes())
            .map_err(|err| KbError::BadRequest(format!("invalid contentBase64: {err}")))?;
        if decoded.len() > MAX_KB_PAYLOAD_BYTES {
            return Err(KbError::BadRequest(format!(
                "decoded payload exceeds {MAX_KB_PAYLOAD_BYTES} bytes limit"
            )));
        }
        return Ok(decoded);
    }
    if let Some(raw_eml) = &cmd.raw_eml {
        return Ok(raw_eml.as_bytes().to_vec());
    }
    // A wrapped document keeps its own content: text sent with it only feeds search.
    if cmd.document_id.is_some() {
        return Ok(Vec::new());
    }
    if let Some(content) = &cmd.content {
        return Ok(content.as_bytes().to_vec());
    }
    if let Some(html) = &cmd.html {
        return Ok(html.as_bytes().to_vec());
    }
    Ok(Vec::new())
}

fn resolve_file_type_and_title(cmd: &CreateKbRecordCommand) -> (String, String) {
    let raw_title = cmd
        .file_name
        .as_deref()
        .or(cmd.title.as_deref())
        .or(cmd.subject.as_deref())
        .unwrap_or("")
        .trim()
        .to_string();

    let inferred_ext = raw_title
        .rsplit_once('.')
        .map(|(_, ext)| ext.trim().to_ascii_lowercase())
        .filter(|ext| !ext.is_empty() && ext.len() <= 16)
        .map(|ext| match ext.as_str() {
            "markdown" => "md".to_string(),
            "htm" => "html".to_string(),
            _ => ext,
        });

    let explicit_ft = cmd
        .file_type
        .as_deref()
        .map(|ft| ft.trim().trim_start_matches('.').to_ascii_lowercase())
        .filter(|ft| !ft.is_empty())
        .map(|ft| match ft.as_str() {
            "markdown" => "md".to_string(),
            "htm" => "html".to_string(),
            _ => ft,
        });

    let file_type = if let Some(ft) = explicit_ft {
        ft
    } else if cmd.raw_eml.is_some()
        || matches!(cmd.capture_source, Some(CaptureSource::MailForward))
    {
        "eml".to_string()
    } else if let Some(ext) = inferred_ext {
        ext
    } else {
        "md".to_string()
    };

    (file_type, raw_title)
}

/// Parse PNG width and height from the IHDR chunk (`bytes[16..24]`).
pub fn parse_png_dimensions(bytes: &[u8]) -> Option<(u32, u32)> {
    const PNG_SIG: [u8; 8] = [137, 80, 78, 71, 13, 10, 26, 10];
    if bytes.len() < 24 || bytes[..8] != PNG_SIG || &bytes[12..16] != b"IHDR" {
        return None;
    }
    let width = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
    let height = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
    Some((width, height))
}

/// Parts of a page that are not text a person reads.
const HIDDEN_HTML: [(&str, &str); 3] = [
    ("<!--", "-->"),
    ("<script", "</script"),
    ("<style", "</style"),
];

fn find_ignoring_case(text: &str, needle: &str) -> Option<usize> {
    text.as_bytes()
        .windows(needle.len())
        .position(|window| window.eq_ignore_ascii_case(needle.as_bytes()))
}

/// `html` without its scripts, styles and comments. One that is never closed
/// stays, and is looked for once: each search can read the whole page.
fn remove_hidden_html(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut unclosed = [false; HIDDEN_HTML.len()];
    let mut rest = html;
    while let Some(tag_start) = rest.find('<') {
        let (text, tag) = rest.split_at(tag_start);
        out.push_str(text);
        let hidden = HIDDEN_HTML
            .iter()
            .zip(&mut unclosed)
            .find(|((open, _), unclosed)| {
                !**unclosed
                    && tag
                        .get(..open.len())
                        .is_some_and(|start| start.eq_ignore_ascii_case(open))
                    // `<styled-box>` is not a style.
                    && (*open == "<!--"
                        || !tag[open.len()..]
                            .starts_with(|next: char| next.is_ascii_alphanumeric()))
            });
        rest = match hidden {
            Some(((open, close), unclosed)) => {
                let after_open = &tag[open.len()..];
                match find_ignoring_case(after_open, close) {
                    Some(end) => {
                        out.push(' ');
                        let after = &after_open[end + close.len()..];
                        // The rest of `</script >`.
                        after.trim_start().strip_prefix('>').unwrap_or(after)
                    }
                    None => {
                        *unclosed = true;
                        out.push('<');
                        &tag[1..]
                    }
                }
            }
            None => {
                out.push('<');
                &tag[1..]
            }
        };
    }
    out.push_str(rest);
    out
}

/// Strip HTML tags and collapse whitespace cleanly for Web Clipper & `.eml` HTML bodies.
pub fn strip_html_tags(html: &str) -> String {
    let html = remove_hidden_html(html);
    let mut out = String::with_capacity(html.len());
    let mut in_tag = false;
    let mut last_space = true;

    for ch in html.chars() {
        match ch {
            '<' => {
                in_tag = true;
                if !last_space {
                    out.push(' ');
                    last_space = true;
                }
            }
            '>' => in_tag = false,
            _ if in_tag => {}
            c if c.is_whitespace() => {
                if !last_space {
                    out.push(' ');
                    last_space = true;
                }
            }
            c => {
                out.push(c);
                last_space = false;
            }
        }
    }

    out.trim()
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
}

/// Extract referenced document IDs from `<m-document-mention id="...">` tags
/// and canonical `rox://kb/<id>` tokens in text.
pub fn extract_document_mentions(text: &str) -> Vec<String> {
    let mut ids = Vec::new();
    let mut seen = HashSet::new();

    // Scan `<m-document-mention ... id="...">`
    let mut search_from = 0;
    while let Some(rel) = text[search_from..].find("<m-document-mention") {
        let start = search_from + rel;
        let Some(end_rel) = text[start..].find('>') else {
            break;
        };
        let tag = &text[start..start + end_rel];
        if let Some(id_attr) = tag.find("id=\"") {
            let val_start = id_attr + 4;
            if let Some(val_end) = tag[val_start..].find('"') {
                let id = tag[val_start..val_start + val_end].trim();
                if !id.is_empty() && seen.insert(id) {
                    ids.push(id.to_string());
                }
            }
        }
        search_from = start + end_rel + 1;
    }

    // Scan `rox://kb/<id>` tokens
    let mut uri_from = 0;
    while let Some(rel) = text[uri_from..].find(KB_URI_PREFIX) {
        let start = uri_from + rel + KB_URI_PREFIX.len();
        let end = text[start..]
            .find(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '_'))
            .map_or(text.len(), |offset| start + offset);
        let id = text[start..end].trim();
        if !id.is_empty() && seen.insert(id) {
            ids.push(id.to_string());
        }
        uri_from = end;
    }

    ids
}

/// Build a single-line snippet for list rows and search results.
pub fn build_snippet(text: &str) -> String {
    let collapsed: String = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut chars = collapsed.chars();
    let prefix: String = chars.by_ref().take(MAX_SNIPPET_CHARS).collect();
    if chars.next().is_some() {
        format!("{prefix}...")
    } else {
        prefix
    }
}

/// Compute lowercase SHA-256 hex digest.
pub fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex::encode(hasher.finalize())
}
