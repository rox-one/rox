//! `POST /email/inbound/raw`: a letter from outside, byte for byte as the mail
//! edge (`services/mail_edge_service`) received it.
//!
//! The envelope travels in a signed header, so the caller is verified before
//! any of the body is read, and the body is checked against the digest in it.

use axum::{
    Json,
    body::{Body, Bytes, to_bytes},
    extract::State,
    http::{HeaderMap, header::CONTENT_LENGTH},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use chrono::Utc;
use mailparse::MailHeaderMap as _;
use nom::{
    IResult, Parser as _,
    branch::alt,
    bytes::complete::{escaped, is_not, tag, tag_no_case},
    character::complete::{anychar, multispace0},
    combinator::{map, opt, rest, value, verify},
    multi::{fold_many0, many0},
    sequence::{delimited, preceded},
};
use rox_user_id::handle::ROX_MAIL_DOMAIN;
use sha2::{Digest, Sha256};

use super::{
    InboundEmailError, InboundEmailPayload, InboundEmailProcessor, InboundEmailResponse,
    MAX_RAW_MIME_BYTES, ROX_INBOUND_SIGNATURE_HEADER, ROX_INBOUND_TIMESTAMP_HEADER,
    constant_time_eq, decode_hex_32, hex_encode, verify_inbound_hmac,
};
use crate::api::context::ApiContext;

#[cfg(test)]
mod test;

/// Request header with the base64 JSON of [`RawMailEnvelope`]. The signature
/// covers this header, not the body.
pub const ROX_INBOUND_ENVELOPE_HEADER: &str = "x-rox-inbound-envelope";

/// Starts the signed text, so a signature made for `POST /email/inbound` never
/// fits this route.
const SIGNATURE_CONTEXT: &str = "rox-inbound-raw-v1\n";

/// The server name in the header that holds the receiving edge's own verdict.
const EDGE_SERVER_NAME: &str = "mx.cloudflare.net";

/// What the SMTP session said about the letter, and the digest of its source.
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct RawMailEnvelope {
    /// The envelope sender; empty for a bounce.
    pub from: String,
    /// The one recipient this call is for, without its `+tag`.
    pub to: String,
    /// Lowercase hex SHA-256 of the request body.
    pub sha256: String,
}

impl InboundEmailProcessor {
    /// Verifies the signed envelope of a raw letter. Only the HMAC secret opens
    /// this route: the caller is outside the service network.
    pub(super) fn authenticate_raw(
        &self,
        headers: &HeaderMap,
        now_unix_secs: i64,
    ) -> Result<RawMailEnvelope, InboundEmailError> {
        let header = |name: &str| headers.get(name).and_then(|value| value.to_str().ok());
        let secret = self
            .hmac_secret
            .as_deref()
            .ok_or(InboundEmailError::Unauthorized)?;
        let (Some(timestamp), Some(signature), Some(envelope)) = (
            header(ROX_INBOUND_TIMESTAMP_HEADER),
            header(ROX_INBOUND_SIGNATURE_HEADER),
            header(ROX_INBOUND_ENVELOPE_HEADER),
        ) else {
            return Err(InboundEmailError::Unauthorized);
        };

        verify_inbound_hmac(
            secret,
            timestamp,
            signature,
            format!("{SIGNATURE_CONTEXT}{envelope}").as_bytes(),
            now_unix_secs,
            self.replay_window_secs,
        )?;

        STANDARD
            .decode(envelope)
            .ok()
            .and_then(|json| serde_json::from_slice(&json).ok())
            .ok_or_else(|| InboundEmailError::InvalidPayload("unreadable envelope".to_owned()))
    }

    /// Delivers one raw letter to the mailbox its envelope names.
    pub(super) async fn process_raw(
        &self,
        envelope: RawMailEnvelope,
        source: Bytes,
        now_unix_secs: i64,
    ) -> Result<InboundEmailResponse, InboundEmailError> {
        let content = source.clone();
        let digest: [u8; 32] =
            email_utils::off_async_workers::off_async_workers(1, move || Sha256::digest(&content))
                .await
                .map_err(|_| InboundEmailError::StorageUnavailable)?
                .into();
        let intact = decode_hex_32(&envelope.sha256)
            .is_some_and(|expected| constant_time_eq(&digest, &expected));
        if !intact {
            return Err(InboundEmailError::IncompleteBody);
        }

        let payload = InboundEmailPayload {
            envelope_from: envelope.from,
            envelope_to: envelope.to,
            message_id: String::new(),
            in_reply_to: None,
            references: Vec::new(),
            subject: None,
            from_header: None,
            to_headers: Vec::new(),
            text_body: None,
            html_body: None,
            raw_mime: None,
            attachments: Vec::new(),
            received_at_unix: Some(now_unix_secs),
        };
        self.accept(payload, Some(source), true, now_unix_secs)
            .await
    }
}

/// Axum HTTP handler mounted at `POST /email/inbound/raw`.
#[tracing::instrument(skip_all, fields(size_bytes = tracing::field::Empty, outcome = tracing::field::Empty))]
pub(crate) async fn handler(
    State(ctx): State<ApiContext>,
    headers: HeaderMap,
    body: Body,
) -> Result<Json<InboundEmailResponse>, InboundEmailError> {
    let result = receive(&ctx.rox_inbound, &headers, body, Utc::now().timestamp()).await;
    let outcome = match &result {
        Ok(_) => "delivered",
        Err(error) => error.into(),
    };
    tracing::Span::current().record("outcome", outcome);
    tracing::info!(outcome, "inbound letter handled");
    result.map(Json)
}

pub(super) async fn receive(
    processor: &InboundEmailProcessor,
    headers: &HeaderMap,
    body: Body,
    now_unix_secs: i64,
) -> Result<InboundEmailResponse, InboundEmailError> {
    let envelope = processor.authenticate_raw(headers, now_unix_secs)?;

    let announced_size = headers
        .get(CONTENT_LENGTH)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<usize>().ok());
    if announced_size.is_some_and(|size| size > MAX_RAW_MIME_BYTES) {
        return Err(InboundEmailError::MessageTooLarge);
    }

    let source = to_bytes(body, MAX_RAW_MIME_BYTES)
        .await
        .map_err(|_| InboundEmailError::IncompleteBody)?;
    tracing::Span::current().record("size_bytes", source.len());
    processor.process_raw(envelope, source, now_unix_secs).await
}

/// Whether the letter belongs in Spam: its visible sender failed DMARC, or it
/// claims to come from this domain without proof.
///
/// Only the first `Authentication-Results` field counts. The edge puts its own
/// above everything the sender wrote; any other may be forged.
pub(super) fn is_unproven_sender(mail: &mailparse::ParsedMail<'_>) -> bool {
    let dmarc = mail
        .headers
        .get_first_value("Authentication-Results")
        .and_then(|results| edge_dmarc_result(&results));
    let claims_this_domain = mail
        .headers
        .get_first_header("From")
        .and_then(|from| mailparse::addrparse_header(from).ok())
        .is_some_and(|from| {
            from.iter()
                .flat_map(|address| match address {
                    mailparse::MailAddr::Single(single) => std::slice::from_ref(single),
                    mailparse::MailAddr::Group(group) => group.addrs.as_slice(),
                })
                .filter_map(|single| single.addr.rsplit_once('@'))
                .any(|(_, domain)| domain.trim().eq_ignore_ascii_case(ROX_MAIL_DOMAIN))
        });

    match dmarc.as_deref() {
        Some("pass") => false,
        Some("fail") => true,
        _ => claims_this_domain,
    }
}

/// The edge's DMARC result, `None` when the field is not the edge's, names no
/// result or names more than one.
fn edge_dmarc_result(field: &str) -> Option<String> {
    let (_, plain) = without_comments_and_quotes(field).ok()?;
    let (_, results) = edge_results(&plain).ok()?;
    let mut results = results.into_iter().flatten();
    let result = results.next()?;
    results
        .next()
        .is_none()
        .then(|| result.to_ascii_lowercase())
}

/// `mx.cloudflare.net [version]; method=result [property=value…]; …`: the
/// result of every DMARC statement, `None` for the other statements.
fn edge_results(plain: &str) -> IResult<&str, Vec<Option<&str>>> {
    let word = || is_not(" \t\r\n;");
    let dmarc = delimited(
        (multispace0, tag_no_case("dmarc=")),
        word(),
        opt(is_not(";")),
    );
    preceded(
        (
            multispace0,
            verify(word(), |server: &str| {
                server.eq_ignore_ascii_case(EDGE_SERVER_NAME)
            }),
            opt(is_not(";")),
        ),
        many0(preceded(
            tag(";"),
            alt((map(dmarc, Some), value(None, opt(is_not(";"))))),
        )),
    )
    .parse(plain)
}

/// Drops comments and quoted strings: both can hold text the sender chose,
/// `;` included.
fn without_comments_and_quotes(field: &str) -> IResult<&str, String> {
    fold_many0(
        alt((
            value("", comment),
            value(
                "",
                delimited(
                    tag("\""),
                    opt(escaped(is_not("\\\""), '\\', anychar)),
                    tag("\""),
                ),
            ),
            is_not("(\""),
            // An unclosed one hides the rest.
            value("", (alt((tag("("), tag("\""))), rest)),
        )),
        String::new,
        |mut plain, piece| {
            plain.push_str(piece);
            plain
        },
    )
    .parse(field)
}

/// A comment up to its closing parenthesis, with the ones nested in it.
fn comment(input: &str) -> IResult<&str, ()> {
    let mut depth = 0_usize;
    let mut escaped = false;
    for (at, character) in input.char_indices() {
        match character {
            _ if escaped => escaped = false,
            '\\' if depth > 0 => escaped = true,
            '(' => depth += 1,
            ')' if depth > 0 => {
                depth -= 1;
                if depth == 0 {
                    return Ok((&input[at + 1..], ()));
                }
            }
            _ if depth == 0 => break,
            _ => {}
        }
    }
    Err(nom::Err::Error(nom::error::Error::new(
        input,
        nom::error::ErrorKind::TakeUntil,
    )))
}

/// A stable id for a letter without a usable `Message-ID`. It leaves out the
/// headers that change when the sender tries again, such as `Received`.
pub(super) fn letter_id(source: &[u8]) -> String {
    let (headers, body_start) = mailparse::parse_headers(source).unwrap_or_default();
    let mut hasher = Sha256::new();
    for name in ["From", "To", "Date", "Subject"] {
        let raw = headers
            .get_first_header(name)
            .map(mailparse::MailHeader::get_value_raw)
            .unwrap_or_default();
        hasher.update(raw);
        hasher.update(b"\n");
    }
    hasher.update(source.get(body_start..).unwrap_or_default());
    let digest: [u8; 32] = hasher.finalize().into();
    format!("<{}@letter-without-id.invalid>", hex_encode(&digest))
}
