//! Conditional simple-event writes. Feature-gated and not exposed by the
//! read-only host. Never retry an ambiguous mutation blindly.
use super::{
    CalDavError, CalendarResource, ICloudCalDav, ICloudCredentials, ICloudEndpoint, MAX_RESPONSE,
};
use calendar_events_core::{
    ics_import::{IcsImportError, parse_ics},
    models::{EventStatus, EventTime},
};
use chrono::{DateTime, Utc};
use reqwest::{Method, StatusCode, header};
use uuid::Uuid;

/// Simple non-recurring, non-invited calendar object mutation.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SimpleWriteKind {
    /// New object with stable operation-derived resource and UID.
    Create,
    /// Replace exactly the observed strong ETag with a preserved raw ICS patch.
    Update,
    /// Remove exactly one explicitly selected simple object with strong ETag.
    Delete,
}
/// Mutation failure contains no account names, hrefs, calendar contents or secrets.
#[derive(Clone, Copy, Debug, PartialEq, Eq, thiserror::Error)]
pub enum SimpleWriteError {
    /// Read-only, unsupported recurring/invited object, or privilege absent.
    #[error("iCloud calendar operation is not supported or writable")]
    Unsupported,
    /// Unsafe resource, malformed event or invalid strong ETag.
    #[error("Invalid iCloud calendar write")]
    Invalid,
    /// Exact conditional request conflicted. Re-read before another edit.
    #[error("iCloud event changed; reload before editing")]
    Conflict,
    /// Request may have reached provider; only readback is safe.
    #[error("iCloud write outcome is uncertain; reload before retry")]
    Uncertain,
    /// Provider authorization expired.
    #[error("iCloud calendar requires reauthorization")]
    ReauthRequired,
    /// Provider unavailable before mutation.
    #[error("iCloud calendar unavailable")]
    Unavailable,
    /// Per-owner new operation quota exhausted.
    #[error("Too many iCloud calendar writes")]
    RateLimited,
}
impl From<CalDavError> for SimpleWriteError {
    fn from(e: CalDavError) -> Self {
        match e {
            CalDavError::ReauthRequired => Self::ReauthRequired,
            CalDavError::UnsafeEndpoint | CalDavError::InvalidRequest => Self::Invalid,
            _ => Self::Unavailable,
        }
    }
}
impl From<IcsImportError> for SimpleWriteError {
    fn from(_: IcsImportError) -> Self {
        Self::Unsupported
    }
}
/// New simple local event, without recurrence, guests or scheduling messages.
pub struct SimpleICloudEvent {
    /// Time of the event (all-day end is exclusive).
    pub time: EventTime,
    /// Plain text title.
    pub title: String,
    /// Plain text description.
    pub description: Option<String>,
    /// Plain text location.
    pub location: Option<String>,
}
/// Patch only known fields. Every untouched raw ICS line/subcomponent remains.
#[derive(Default)]
pub struct SimpleICloudPatch {
    /// Replace event time (canonical UTC or all-day date).
    pub time: Option<EventTime>,
    /// Replace title.
    pub title: Option<String>,
    /// Set or explicitly remove description.
    pub description: Option<Option<String>>,
    /// Set or explicitly remove location.
    pub location: Option<Option<String>>,
}
/// Exact conditional payload bound to one validated collection member.
/// No owner identity here; durable host reservation must supply that fence.
pub struct ConditionalWritePlan {
    pub(crate) kind: SimpleWriteKind,
    pub(crate) collection: ICloudEndpoint,
    pub(crate) resource: ICloudEndpoint,
    pub(crate) expected_etag: Option<String>,
    pub(crate) payload: Option<String>,
}
/// Confirmed provider readback: None only for explicit verified deletion.
pub struct WriteReceipt {
    /// Current opaque ETag and raw iCalendar after successful readback.
    pub resource: Option<CalendarResource>,
}
fn write_member(collection: &ICloudEndpoint, resource: &ICloudEndpoint) -> bool {
    collection.member(resource)
        && resource
            .0
            .path()
            .strip_prefix(collection.0.path())
            .is_some_and(|suffix| {
                suffix.ends_with(".ics")
                    && suffix.len() > 4
                    && suffix.bytes().all(|b| {
                        b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b'~')
                    })
            })
}
/// Advisory owner-visible write metadata. Mutation planning repeats every check.
pub(crate) fn supports_simple_write(collection: &str, href: &str, etag: &str, raw: &str) -> bool {
    let (Ok(collection), Ok(href)) = (
        ICloudEndpoint::from_server_href(collection),
        ICloudEndpoint::from_server_href(href),
    ) else {
        return false;
    };
    write_member(&collection, &href) && strong_etag(etag) && simple(raw).is_ok()
}
fn strong_etag(etag: &str) -> bool {
    etag.len() >= 2
        && etag.len() <= 1024
        && etag.starts_with('"')
        && etag.ends_with('"')
        && etag.as_bytes()[1..etag.len() - 1]
            .iter()
            .all(|b| *b == 0x21 || (0x23..=0x7e).contains(b))
}
fn escape_text(value: &str) -> Result<String, SimpleWriteError> {
    if value.len() > 64 * 1024
        || value
            .chars()
            .any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t'))
    {
        return Err(SimpleWriteError::Invalid);
    }
    let mut text = String::new();
    for c in value.replace("\r\n", "\n").replace('\r', "\n").chars() {
        match c {
            '\\' => text.push_str("\\\\"),
            ';' => text.push_str("\\;"),
            ',' => text.push_str("\\,"),
            '\n' => text.push_str("\\n"),
            _ => text.push(c),
        }
    }
    Ok(text)
}
fn folded(line: &str, newline: &str) -> String {
    let mut result = String::new();
    let mut width = 0;
    for c in line.chars() {
        if width + c.len_utf8() > 75 {
            result.push_str(newline);
            result.push(' ');
            width = 1
        }
        result.push(c);
        width += c.len_utf8();
    }
    result.push_str(newline);
    result
}
fn time_lines(time: &EventTime) -> Result<Vec<String>, SimpleWriteError> {
    if !time.has_positive_duration() {
        return Err(SimpleWriteError::Invalid);
    }
    Ok(match time {
        EventTime::AllDay {
            start_date,
            end_date,
        } => vec![
            format!("DTSTART;VALUE=DATE:{}", start_date.format("%Y%m%d")),
            format!("DTEND;VALUE=DATE:{}", end_date.format("%Y%m%d")),
        ],
        EventTime::Timed {
            starts_at, ends_at, ..
        } => vec![
            format!("DTSTART:{}", starts_at.format("%Y%m%dT%H%M%SZ")),
            format!("DTEND:{}", ends_at.format("%Y%m%dT%H%M%SZ")),
        ],
    })
}
struct RawLine {
    raw: String,
    unfolded: String,
}
fn groups(raw: &str) -> Result<(Vec<RawLine>, &str), SimpleWriteError> {
    if raw.len() > MAX_RESPONSE {
        return Err(SimpleWriteError::Invalid);
    }
    let crlf = raw.matches("\r\n").count();
    let lf = raw.matches('\n').count();
    if crlf > 0 && crlf != lf {
        return Err(SimpleWriteError::Invalid);
    }
    let newline = if crlf > 0 { "\r\n" } else { "\n" };
    let mut lines: Vec<RawLine> = Vec::new();
    for part in raw.split_inclusive('\n') {
        let value = part.trim_end_matches(['\r', '\n']);
        if value.starts_with(' ') || value.starts_with('\t') {
            let parent = lines.last_mut().ok_or(SimpleWriteError::Invalid)?;
            parent.raw.push_str(part);
            parent.unfolded.push_str(&value[1..]);
        } else {
            lines.push(RawLine {
                raw: part.into(),
                unfolded: value.into(),
            })
        }
    }
    Ok((lines, newline))
}
fn line_parts(line: &str) -> Result<(&str, &str, &str), SimpleWriteError> {
    let mut quoted = false;
    let mut colon = None;
    for (i, c) in line.char_indices() {
        if c == '"' {
            quoted = !quoted
        } else if c == ':' && !quoted {
            colon = Some(i);
            break;
        }
    }
    let i = colon.ok_or(SimpleWriteError::Invalid)?;
    let prefix = &line[..i];
    let name = prefix.split(';').next().ok_or(SimpleWriteError::Invalid)?;
    Ok((name, prefix, &line[i + 1..]))
}
fn simple(raw: &str) -> Result<(), SimpleWriteError> {
    let object = parse_ics(raw, None)?;
    let event = object.master.ok_or(SimpleWriteError::Unsupported)?;
    if !object.exceptions.is_empty()
        || !event.recurrence_lines.is_empty()
        || event.status == Some(EventStatus::Cancelled)
        || event.time.is_none()
    {
        return Err(SimpleWriteError::Unsupported);
    }
    let (lines, _) = groups(raw)?;
    for line in lines {
        if line.unfolded.is_empty() {
            continue;
        }
        let (name, _, _) = line_parts(&line.unfolded)?;
        if [
            "ATTENDEE",
            "ORGANIZER",
            "METHOD",
            "RECURRENCE-ID",
            "RRULE",
            "RDATE",
            "EXDATE",
            "EXRULE",
        ]
        .iter()
        .any(|n| name.eq_ignore_ascii_case(n))
        {
            return Err(SimpleWriteError::Unsupported);
        }
    }
    Ok(())
}
fn create_ical(
    operation: Uuid,
    created_at: DateTime<Utc>,
    event: &SimpleICloudEvent,
) -> Result<String, SimpleWriteError> {
    if operation.is_nil() {
        return Err(SimpleWriteError::Invalid);
    }
    let mut lines = vec![
        "BEGIN:VCALENDAR".into(),
        "VERSION:2.0".into(),
        "PRODID:-//ROX//ROX Calendar//EN".into(),
        "BEGIN:VEVENT".into(),
        format!("UID:{operation}@rox.one"),
        format!("DTSTAMP:{}", created_at.format("%Y%m%dT%H%M%SZ")),
        format!("SUMMARY:{}", escape_text(&event.title)?),
    ];
    lines.extend(time_lines(&event.time)?);
    if let Some(value) = &event.description {
        lines.push(format!("DESCRIPTION:{}", escape_text(value)?))
    }
    if let Some(value) = &event.location {
        lines.push(format!("LOCATION:{}", escape_text(value)?))
    }
    lines.extend(["END:VEVENT".into(), "END:VCALENDAR".into()]);
    let raw: String = lines.iter().map(|line| folded(line, "\r\n")).collect();
    simple(&raw)?;
    Ok(raw)
}
/// Patch only a single simple object; reject recurrence, invites and scheduling.
/// Unknown properties, parameters, alarms and all unchanged physical lines
/// retain their original bytes; changed known TEXT lines are RFC5545 escaped.
pub fn patch_simple_ics(raw: &str, patch: &SimpleICloudPatch) -> Result<String, SimpleWriteError> {
    simple(raw)?;
    let (lines, newline) = groups(raw)?;
    let mut result = String::new();
    let mut stack: Vec<String> = Vec::new();
    let mut title_done = false;
    let mut desc_done = false;
    let mut loc_done = false;
    for line in lines {
        if line.unfolded.is_empty() {
            result.push_str(&line.raw);
            continue;
        }
        let (name, prefix, value) = line_parts(&line.unfolded)?;
        if name.eq_ignore_ascii_case("BEGIN") {
            stack.push(value.to_ascii_uppercase());
            result.push_str(&line.raw);
            continue;
        }
        if name.eq_ignore_ascii_case("END") {
            if stack.len() == 2 && stack[1] == "VEVENT" {
                if let Some(time) = &patch.time {
                    for v in time_lines(time)? {
                        result.push_str(&folded(&v, newline))
                    }
                }
                if !title_done {
                    if let Some(v) = &patch.title {
                        result.push_str(&folded(&format!("SUMMARY:{}", escape_text(v)?), newline))
                    }
                }
                if !desc_done {
                    if let Some(Some(v)) = &patch.description {
                        result.push_str(&folded(
                            &format!("DESCRIPTION:{}", escape_text(v)?),
                            newline,
                        ))
                    }
                }
                if !loc_done {
                    if let Some(Some(v)) = &patch.location {
                        result.push_str(&folded(&format!("LOCATION:{}", escape_text(v)?), newline))
                    }
                }
            }
            stack.pop();
            result.push_str(&line.raw);
            continue;
        }
        if stack.len() == 2 && stack[1] == "VEVENT" {
            if patch.time.is_some()
                && ["DTSTART", "DTEND", "DURATION"]
                    .iter()
                    .any(|n| name.eq_ignore_ascii_case(n))
            {
                continue;
            }
            if name.eq_ignore_ascii_case("SUMMARY") {
                if let Some(v) = &patch.title {
                    title_done = true;
                    result.push_str(&folded(&format!("{prefix}:{}", escape_text(v)?), newline));
                    continue;
                }
            }
            if name.eq_ignore_ascii_case("DESCRIPTION") {
                if let Some(v) = &patch.description {
                    desc_done = true;
                    if let Some(v) = v {
                        result.push_str(&folded(&format!("{prefix}:{}", escape_text(v)?), newline))
                    }
                    continue;
                }
            }
            if name.eq_ignore_ascii_case("LOCATION") {
                if let Some(v) = &patch.location {
                    loc_done = true;
                    if let Some(v) = v {
                        result.push_str(&folded(&format!("{prefix}:{}", escape_text(v)?), newline))
                    }
                    continue;
                }
            }
        }
        result.push_str(&line.raw);
    }
    if result.len() > MAX_RESPONSE {
        return Err(SimpleWriteError::Invalid);
    }
    simple(&result)?;
    Ok(result)
}
impl ConditionalWritePlan {
    /// Stable operation ID and persisted creation instant must be reused on retry.
    pub fn create(
        collection: ICloudEndpoint,
        operation: Uuid,
        created_at: DateTime<Utc>,
        event: &SimpleICloudEvent,
    ) -> Result<Self, SimpleWriteError> {
        let resource = collection
            .resolve(&format!("{}{}.ics", collection.0.path(), operation))
            .map_err(SimpleWriteError::from)?;
        if !write_member(&collection, &resource) {
            return Err(SimpleWriteError::Invalid);
        }
        Ok(Self {
            kind: SimpleWriteKind::Create,
            collection,
            resource,
            expected_etag: None,
            payload: Some(create_ical(operation, created_at, event)?),
        })
    }
    /// Update exactly an observed strong ETag, preserving unknown ICS.
    pub fn update(
        collection: ICloudEndpoint,
        resource: &CalendarResource,
        patch: &SimpleICloudPatch,
    ) -> Result<Self, SimpleWriteError> {
        if !write_member(&collection, &resource.href) || !strong_etag(&resource.etag) {
            return Err(SimpleWriteError::Invalid);
        }
        Ok(Self {
            kind: SimpleWriteKind::Update,
            collection,
            resource: resource.href.clone(),
            expected_etag: Some(resource.etag.clone()),
            payload: Some(patch_simple_ics(&resource.ical, patch)?),
        })
    }
    /// Explicit simple deletion only; never called by sync or disconnect.
    pub fn delete(
        collection: ICloudEndpoint,
        resource: &CalendarResource,
    ) -> Result<Self, SimpleWriteError> {
        if !write_member(&collection, &resource.href) || !strong_etag(&resource.etag) {
            return Err(SimpleWriteError::Invalid);
        }
        simple(&resource.ical)?;
        Ok(Self {
            kind: SimpleWriteKind::Delete,
            collection,
            resource: resource.href.clone(),
            expected_etag: Some(resource.etag.clone()),
            payload: None,
        })
    }
    /// Restore a trusted durable intent, independently repeating URL/ETag/payload checks.
    pub(crate) fn restore(
        kind: SimpleWriteKind,
        collection: ICloudEndpoint,
        resource: ICloudEndpoint,
        etag: Option<String>,
        payload: Option<String>,
    ) -> Result<Self, SimpleWriteError> {
        if !write_member(&collection, &resource) {
            return Err(SimpleWriteError::Invalid);
        }
        match kind {
            SimpleWriteKind::Create if etag.is_none() && payload.is_some() => {}
            SimpleWriteKind::Update
                if etag.as_deref().is_some_and(strong_etag) && payload.is_some() => {}
            SimpleWriteKind::Delete
                if etag.as_deref().is_some_and(strong_etag) && payload.is_none() => {}
            _ => return Err(SimpleWriteError::Invalid),
        }
        if let Some(ical) = &payload {
            simple(ical)?
        }
        Ok(Self {
            kind,
            collection,
            resource,
            expected_etag: etag,
            payload,
        })
    }
    /// Conditional header to attach; never a bare PUT or DELETE.
    pub(crate) fn condition(&self) -> (&'static str, &str) {
        match self.kind {
            SimpleWriteKind::Create => ("If-None-Match", "*"),
            _ => (
                "If-Match",
                self.expected_etag.as_deref().expect("validated ETag"),
            ),
        }
    }
}
fn same_payload(expected: &str, actual: &str) -> bool {
    let (Ok((a, _)), Ok((b, _))) = (groups(expected), groups(actual)) else {
        return false;
    };
    a.into_iter()
        .filter(|l| !l.unfolded.is_empty())
        .map(|l| l.unfolded)
        .eq(b
            .into_iter()
            .filter(|l| !l.unfolded.is_empty())
            .map(|l| l.unfolded))
}
impl ICloudCalDav {
    /// Check provider ACL immediately before a host rechecks its durable fence.
    /// A calendar's cached privilege set is insufficient for a specific member.
    pub(crate) async fn verify_write_privileges(
        &self,
        plan: &ConditionalWritePlan,
        auth: &ICloudCredentials,
    ) -> Result<(), SimpleWriteError> {
        let collection = self.current_privileges(&plan.collection, auth).await?;
        let allowed = match plan.kind {
            SimpleWriteKind::Create => collection.can_create,
            SimpleWriteKind::Delete => collection.can_delete,
            SimpleWriteKind::Update => {
                collection.can_update
                    && self
                        .current_privileges(&plan.resource, auth)
                        .await?
                        .can_update
            }
        };
        if allowed {
            Ok(())
        } else {
            Err(SimpleWriteError::Unsupported)
        }
    }
    async fn read_resource(
        &self,
        plan: &ConditionalWritePlan,
        auth: &ICloudCredentials,
    ) -> Result<Option<CalendarResource>, SimpleWriteError> {
        let url = ICloudEndpoint::validated(plan.resource.0.clone())?;
        if !write_member(&plan.collection, &url) {
            return Err(SimpleWriteError::Invalid);
        }
        let mut response = self
            .client
            .get(url.0)
            .basic_auth(auth.login(), Some(auth.password().expose()))
            .send()
            .await
            .map_err(|_| SimpleWriteError::Unavailable)?;
        match response.status() {
            StatusCode::NOT_FOUND | StatusCode::GONE => return Ok(None),
            StatusCode::UNAUTHORIZED => return Err(SimpleWriteError::ReauthRequired),
            StatusCode::OK => {}
            _ => return Err(SimpleWriteError::Unavailable),
        }
        let etag = response
            .headers()
            .get(header::ETAG)
            .and_then(|v| v.to_str().ok())
            .filter(|v| strong_etag(v))
            .ok_or(SimpleWriteError::Uncertain)?
            .to_owned();
        if response
            .content_length()
            .is_some_and(|n| n > MAX_RESPONSE as u64)
        {
            return Err(SimpleWriteError::Uncertain);
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| SimpleWriteError::Unavailable)?
        {
            if chunk.len() > MAX_RESPONSE.saturating_sub(bytes.len()) {
                return Err(SimpleWriteError::Uncertain);
            }
            bytes.extend_from_slice(&chunk);
        }
        let ical = String::from_utf8(bytes).map_err(|_| SimpleWriteError::Uncertain)?;
        Ok(Some(CalendarResource {
            href: plan.resource.clone(),
            etag,
            ical,
        }))
    }
    /// Reconcile without issuing a mutation. Exact readback is necessary for
    /// recovery; provider reordering/unexpected changes deliberately remain uncertain.
    pub(crate) async fn readback(
        &self,
        plan: &ConditionalWritePlan,
        auth: &ICloudCredentials,
    ) -> Result<WriteReceipt, SimpleWriteError> {
        let resource = self.read_resource(plan, auth).await?;
        match (plan.kind, &resource) {
            (SimpleWriteKind::Delete, None) => Ok(WriteReceipt { resource }),
            (SimpleWriteKind::Create | SimpleWriteKind::Update, Some(actual))
                if plan
                    .payload
                    .as_deref()
                    .is_some_and(|p| same_payload(p, &actual.ical)) =>
            {
                Ok(WriteReceipt { resource })
            }
            _ => Err(SimpleWriteError::Conflict),
        }
    }
    fn build_conditional_request(
        &self,
        plan: &ConditionalWritePlan,
        auth: &ICloudCredentials,
    ) -> Result<reqwest::Request, SimpleWriteError> {
        let url = ICloudEndpoint::validated(plan.resource.0.clone())?;
        if !write_member(&plan.collection, &url) {
            return Err(SimpleWriteError::Invalid);
        }
        let method = match plan.kind {
            SimpleWriteKind::Delete => Method::DELETE,
            _ => Method::PUT,
        };
        let (header, value) = plan.condition();
        let mut request = self
            .client
            .request(method, url.0)
            .header(header, value)
            .basic_auth(auth.login(), Some(auth.password().expose()));
        if let Some(body) = &plan.payload {
            request = request
                .header("Content-Type", "text/calendar; charset=utf-8")
                .body(body.clone())
        }
        request.build().map_err(|_| SimpleWriteError::Invalid)
    }
    /// Exactly one conditional mutation attempt, no blind retries. The caller
    /// must have revalidated a live owner/generation/selection/write lease after
    /// verify_write_privileges and before this call.
    pub(crate) async fn conditional_write(
        &self,
        plan: &ConditionalWritePlan,
        auth: &ICloudCredentials,
    ) -> Result<WriteReceipt, SimpleWriteError> {
        let request = self.build_conditional_request(plan, auth)?;
        let response = self.client.execute(request).await;
        let status = match response {
            Ok(response) => response.status(),
            Err(_) => {
                return self
                    .readback(plan, auth)
                    .await
                    .map_err(|_| SimpleWriteError::Uncertain);
            }
        };
        match status {
            StatusCode::UNAUTHORIZED => Err(SimpleWriteError::ReauthRequired),
            StatusCode::FORBIDDEN => Err(SimpleWriteError::Unsupported),
            StatusCode::PRECONDITION_FAILED
            | StatusCode::CONFLICT
            | StatusCode::NOT_FOUND
            | StatusCode::GONE => self.readback(plan, auth).await.map_err(|e| {
                if e == SimpleWriteError::Conflict {
                    SimpleWriteError::Conflict
                } else {
                    SimpleWriteError::Uncertain
                }
            }),
            status if status.is_success() => self
                .readback(plan, auth)
                .await
                .map_err(|_| SimpleWriteError::Uncertain),
            _ => self
                .readback(plan, auth)
                .await
                .map_err(|_| SimpleWriteError::Uncertain),
        }
    }
}
#[cfg(test)]
mod test;
