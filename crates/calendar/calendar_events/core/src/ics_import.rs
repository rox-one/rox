//! Bounded RFC 5545 import for private read-only CalDAV objects.
//! Unsupported recurrence ranges/custom timezone semantics fail closed; raw
//! ICS remains cached for future interpretation, never silently rewritten.
use super::models::{EventStart, EventStatus, EventTime};
use chrono::{DateTime, Duration, LocalResult, NaiveDate, NaiveDateTime, TimeZone, Utc};
use chrono_tz::Tz;
use std::collections::{BTreeMap, BTreeSet};

const MAX_ICS: usize = 8 * 1024 * 1024;
const MAX_LINE: usize = 64 * 1024;
const MAX_EVENTS: usize = 1024;
const MAX_DEPTH: usize = 32;

/// Import failure intentionally contains no calendar content.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum IcsImportError {
    /// Malformed iCalendar component or content line.
    #[error("Invalid iCalendar resource")]
    Invalid,
    /// Bounded parser or recurrence input limit exceeded.
    #[error("iCalendar resource limit exceeded")]
    Limit,
    /// Unsupported calendar semantics must not be approximated.
    #[error("Unsupported iCalendar time or recurrence semantics")]
    Unsupported,
}
/// Exactly one VEVENT component, with optional detached occurrence ID.
pub struct ImportedIcsEvent {
    /// Original occurrence ID for a detached exception.
    pub recurrence_id: Option<EventStart>,
    /// Event time; a cancelled exception may not have DTSTART.
    pub time: Option<EventTime>,
    /// Canonical DTSTART line for bounded recurrence expansion.
    pub recurrence_start: Option<String>,
    /// Normalized recurrence properties, including RDATE and EXDATE.
    pub recurrence_lines: Vec<String>,
    /// Title; None on exception means inherit.
    pub title: Option<String>,
    /// Description; None on exception means inherit.
    pub description: Option<String>,
    /// Location; None on exception means inherit.
    pub location: Option<String>,
    /// Confirmed/tentative/cancelled if explicitly supplied.
    pub status: Option<EventStatus>,
}
/// One CalDAV object represents one UID, potentially containing exceptions.
pub struct ImportedIcsObject {
    /// Stable RFC 5545 UID within its calendar collection.
    pub uid: String,
    /// Series master, if present.
    pub master: Option<ImportedIcsEvent>,
    /// Detached exceptions with exact original occurrence identities.
    pub exceptions: Vec<ImportedIcsEvent>,
}
struct Line {
    name: String,
    params: BTreeMap<String, String>,
    value: String,
}
fn split_quoted(input: &str, delimiter: char) -> Result<Vec<&str>, IcsImportError> {
    let mut quoted = false;
    let mut result = Vec::new();
    let mut start = 0;
    for (i, c) in input.char_indices() {
        if c == '"' {
            quoted = !quoted
        } else if c == delimiter && !quoted {
            result.push(&input[start..i]);
            start = i + c.len_utf8()
        }
    }
    if quoted {
        return Err(IcsImportError::Invalid);
    }
    result.push(&input[start..]);
    Ok(result)
}
fn parse_line(raw: &str) -> Result<Line, IcsImportError> {
    let mut quoted = false;
    let mut colon = None;
    for (i, c) in raw.char_indices() {
        if c == '"' {
            quoted = !quoted
        } else if c == ':' && !quoted {
            colon = Some(i);
            break;
        }
    }
    let i = colon.ok_or(IcsImportError::Invalid)?;
    let parts = split_quoted(&raw[..i], ';')?;
    let name = parts[0].to_ascii_uppercase();
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
        return Err(IcsImportError::Invalid);
    }
    let mut params = BTreeMap::new();
    for p in &parts[1..] {
        let (key, value) = p.split_once('=').ok_or(IcsImportError::Invalid)?;
        let value = value
            .strip_prefix('"')
            .and_then(|v| v.strip_suffix('"'))
            .unwrap_or(value);
        if key.is_empty()
            || value.is_empty()
            || params
                .insert(key.to_ascii_uppercase(), value.to_owned())
                .is_some()
        {
            return Err(IcsImportError::Invalid);
        }
    }
    Ok(Line {
        name,
        params,
        value: raw[i + 1..].to_owned(),
    })
}
fn unfolded(input: &str) -> Result<Vec<String>, IcsImportError> {
    if input.len() > MAX_ICS {
        return Err(IcsImportError::Limit);
    }
    let mut result: Vec<String> = Vec::new();
    for raw in input.lines() {
        let raw = raw.strip_suffix('\r').unwrap_or(raw);
        if raw.chars().any(|c| c.is_control() && c != '\t') {
            return Err(IcsImportError::Invalid);
        }
        if raw.starts_with(' ') || raw.starts_with('\t') {
            let line = result.last_mut().ok_or(IcsImportError::Invalid)?;
            if line.len().saturating_add(raw.len() - 1) > MAX_LINE {
                return Err(IcsImportError::Limit);
            }
            line.push_str(&raw[1..]);
        } else {
            if raw.len() > MAX_LINE || result.len() >= 100_000 {
                return Err(IcsImportError::Limit);
            }
            result.push(raw.into());
        }
    }
    Ok(result)
}
fn one<'a>(lines: &'a [Line], name: &str) -> Result<Option<&'a Line>, IcsImportError> {
    let mut iter = lines.iter().filter(|l| l.name == name);
    let first = iter.next();
    if iter.next().is_some() {
        return Err(IcsImportError::Invalid);
    }
    Ok(first)
}
fn text_value(l: &Line) -> Result<String, IcsImportError> {
    let mut result = String::new();
    let mut iter = l.value.chars();
    while let Some(c) = iter.next() {
        if c != '\\' {
            result.push(c);
            continue;
        }
        result.push(match iter.next() {
            Some('n' | 'N') => '\n',
            Some('\\') => '\\',
            Some(';') => ';',
            Some(',') => ',',
            _ => return Err(IcsImportError::Invalid),
        });
    }
    Ok(result)
}
struct ParsedStart {
    start: EventStart,
    zone: Option<Tz>,
    canonical: String,
}
fn parse_start(line: &Line, floating_zone: Option<Tz>) -> Result<ParsedStart, IcsImportError> {
    let value = line.params.get("VALUE").map(|v| v.as_str());
    if value
        .is_some_and(|v| !v.eq_ignore_ascii_case("DATE") && !v.eq_ignore_ascii_case("DATE-TIME"))
    {
        return Err(IcsImportError::Unsupported);
    }
    let is_date = value.is_some_and(|v| v.eq_ignore_ascii_case("DATE"));
    let tz = line.params.get("TZID");
    if is_date {
        if tz.is_some() {
            return Err(IcsImportError::Invalid);
        }
        let date = NaiveDate::parse_from_str(&line.value, "%Y%m%d")
            .map_err(|_| IcsImportError::Invalid)?;
        return Ok(ParsedStart {
            start: EventStart::AllDay(date),
            zone: None,
            canonical: format!("DTSTART;VALUE=DATE:{}", date.format("%Y%m%d")),
        });
    }
    let (naive, zone, instant) = if let Some(raw) = line.value.strip_suffix('Z') {
        if tz.is_some() {
            return Err(IcsImportError::Invalid);
        }
        let naive = NaiveDateTime::parse_from_str(raw, "%Y%m%dT%H%M%S")
            .map_err(|_| IcsImportError::Invalid)?;
        (naive, None, naive.and_utc())
    } else {
        let zone = match tz {
            Some(name) => name
                .parse::<Tz>()
                .map_err(|_| IcsImportError::Unsupported)?,
            None => floating_zone.ok_or(IcsImportError::Unsupported)?,
        };
        let naive = NaiveDateTime::parse_from_str(&line.value, "%Y%m%dT%H%M%S")
            .map_err(|_| IcsImportError::Invalid)?;
        // RFC 5545 uses the first instant for an ambiguous local time. Nonexistent
        // wall time needs the pre-transition offset; refuse rather than guess.
        let local = match zone.from_local_datetime(&naive) {
            LocalResult::Single(v) => v,
            LocalResult::Ambiguous(a, b) => a.min(b),
            LocalResult::None => return Err(IcsImportError::Unsupported),
        };
        (naive, Some(zone), local.with_timezone(&Utc))
    };
    let canonical = match zone {
        Some(zone) => format!(
            "DTSTART;TZID={}:{}",
            zone.name(),
            naive.format("%Y%m%dT%H%M%S")
        ),
        None => format!("DTSTART:{}", instant.format("%Y%m%dT%H%M%SZ")),
    };
    Ok(ParsedStart {
        start: EventStart::Timed(instant),
        zone,
        canonical,
    })
}
fn duration(value: &str) -> Result<Duration, IcsImportError> {
    let value = value.strip_prefix('P').ok_or(IcsImportError::Unsupported)?;
    let mut sum = 0i64;
    let mut n = 0i64;
    let mut digits = false;
    let mut time = false;
    let mut seen = BTreeSet::new();
    let mut week = false;
    let mut time_parts = 0;
    for c in value.chars() {
        if c.is_ascii_digit() {
            n = n
                .checked_mul(10)
                .and_then(|x| x.checked_add(i64::from(c as u8 - b'0')))
                .ok_or(IcsImportError::Limit)?;
            digits = true;
            continue;
        }
        if c == 'T' && !digits && !time && !week {
            time = true;
            continue;
        }
        if !digits || !seen.insert(c) {
            return Err(IcsImportError::Invalid);
        }
        let mult = match (time, c) {
            (false, 'W') if seen.len() == 1 => {
                week = true;
                604800
            }
            (false, 'D') if !week => 86400,
            (true, 'H') => 3600,
            (true, 'M') => 60,
            (true, 'S') => 1,
            _ => return Err(IcsImportError::Unsupported),
        };
        if time {
            time_parts += 1;
        }
        if week && seen.len() != 1 {
            return Err(IcsImportError::Invalid);
        }
        sum = sum
            .checked_add(n.checked_mul(mult).ok_or(IcsImportError::Limit)?)
            .ok_or(IcsImportError::Limit)?;
        n = 0;
        digits = false;
    }
    if digits || seen.is_empty() || (time && time_parts == 0) || sum <= 0 || sum > 366 * 86400 * 5 {
        return Err(IcsImportError::Invalid);
    }
    Ok(Duration::seconds(sum))
}
fn event_time(
    lines: &[Line],
    start: &ParsedStart,
    floating: Option<Tz>,
) -> Result<EventTime, IcsImportError> {
    let end = one(lines, "DTEND")?;
    let dur = one(lines, "DURATION")?;
    if end.is_some() && dur.is_some() {
        return Err(IcsImportError::Invalid);
    }
    let parsed_end = end
        .map(|v| parse_start(v, floating.or(start.zone)))
        .transpose()?;
    let duration = dur.map(|v| duration(&v.value)).transpose()?;
    let t = match start.start {
        EventStart::AllDay(date) => {
            let end_date = match parsed_end.as_ref().map(|p| &p.start) {
                Some(EventStart::AllDay(d)) => *d,
                Some(_) => return Err(IcsImportError::Invalid),
                None => {
                    let dur = duration.unwrap_or(Duration::days(1));
                    if dur.num_seconds() % 86400 != 0 {
                        return Err(IcsImportError::Unsupported);
                    }
                    date.checked_add_signed(dur).ok_or(IcsImportError::Limit)?
                }
            };
            EventTime::AllDay {
                start_date: date,
                end_date,
            }
        }
        EventStart::Timed(instant) => {
            let ends_at = match parsed_end.as_ref().map(|p| &p.start) {
                Some(EventStart::Timed(d)) => *d,
                Some(_) => return Err(IcsImportError::Invalid),
                None => {
                    let dur = duration.unwrap_or(Duration::zero());
                    // Nominal calendar-day durations in a timezone can cross DST. Preserve
                    // raw data and refuse this case until a nominal-duration projector exists.
                    if start.zone.is_some() && dur.num_seconds() >= 86400 {
                        return Err(IcsImportError::Unsupported);
                    }
                    instant
                        .checked_add_signed(dur)
                        .ok_or(IcsImportError::Limit)?
                }
            };
            EventTime::Timed {
                starts_at: instant,
                ends_at,
                time_zone: start.zone.map(|z| z.name().to_owned()),
            }
        }
    };
    if !t.is_valid() {
        return Err(IcsImportError::Invalid);
    }
    Ok(t)
}
fn recurrence(
    lines: &[Line],
    floating: Option<Tz>,
    start: &ParsedStart,
) -> Result<Vec<String>, IcsImportError> {
    let mut result = Vec::new();
    for line in lines {
        match line.name.as_str() {
            "RRULE" => {
                if !line.params.is_empty() || line.value.is_empty() || line.value.len() > 4096 {
                    return Err(IcsImportError::Unsupported);
                }
                result.push(format!("RRULE:{}", line.value));
            }
            "EXRULE" => return Err(IcsImportError::Unsupported),
            "RDATE" | "EXDATE" => {
                // Normalize each recurrence date to date or absolute UTC. Unsupported
                // PERIOD and custom TZID data fail instead of disappearing.
                for value in line.value.split(',') {
                    let item = Line {
                        name: line.name.clone(),
                        params: line.params.clone(),
                        value: value.into(),
                    };
                    let parsed = parse_start(&item, floating.or(start.zone))?;
                    let normalized = match (&start.start, parsed.start) {
                        (EventStart::AllDay(_), EventStart::AllDay(d)) => {
                            format!("{};VALUE=DATE:{}", line.name, d.format("%Y%m%d"))
                        }
                        (EventStart::Timed(_), EventStart::Timed(dt)) => {
                            format!("{}:{}", line.name, dt.format("%Y%m%dT%H%M%SZ"))
                        }
                        _ => return Err(IcsImportError::Invalid),
                    };
                    result.push(normalized);
                }
            }
            _ => {}
        }
        if result.len() > 4096 {
            return Err(IcsImportError::Limit);
        }
    }
    Ok(result)
}
fn component(
    lines: &[Line],
    floating: Option<Tz>,
) -> Result<(String, ImportedIcsEvent), IcsImportError> {
    let uid = text_value(one(lines, "UID")?.ok_or(IcsImportError::Invalid)?)?;
    if uid.is_empty() || uid.len() > 1024 || uid.chars().any(char::is_control) {
        return Err(IcsImportError::Invalid);
    }
    let status = one(lines, "STATUS")?
        .map(|l| match l.value.to_ascii_uppercase().as_str() {
            "CONFIRMED" => Ok(EventStatus::Confirmed),
            "TENTATIVE" => Ok(EventStatus::Tentative),
            "CANCELLED" => Ok(EventStatus::Cancelled),
            _ => Err(IcsImportError::Invalid),
        })
        .transpose()?;
    let start = one(lines, "DTSTART")?
        .map(|l| parse_start(l, floating))
        .transpose()?;
    let recurrence_id = one(lines, "RECURRENCE-ID")?
        .map(|l| {
            if l.params.contains_key("RANGE") {
                return Err(IcsImportError::Unsupported);
            }
            parse_start(l, floating.or(start.as_ref().and_then(|s| s.zone))).map(|p| p.start)
        })
        .transpose()?;
    if start.is_none() && status != Some(EventStatus::Cancelled) {
        return Err(IcsImportError::Invalid);
    }
    let time = start
        .as_ref()
        .map(|s| event_time(lines, s, floating))
        .transpose()?;
    let recurrence_lines = match &start {
        Some(s) => recurrence(lines, floating, s)?,
        None => vec![],
    };
    if recurrence_id.is_some() && !recurrence_lines.is_empty() {
        return Err(IcsImportError::Unsupported);
    }
    let event = ImportedIcsEvent {
        recurrence_id,
        time,
        recurrence_start: start.map(|s| s.canonical),
        recurrence_lines,
        title: one(lines, "SUMMARY")?.map(text_value).transpose()?,
        description: one(lines, "DESCRIPTION")?.map(text_value).transpose()?,
        location: one(lines, "LOCATION")?.map(text_value).transpose()?,
        status,
    };
    Ok((uid, event))
}
/// Parse one resource without exposing data or interpreting floating times
/// without an explicitly selected owner/calendar timezone.
pub fn parse_ics(
    input: &str,
    floating_zone: Option<Tz>,
) -> Result<ImportedIcsObject, IcsImportError> {
    let mut stack: Vec<String> = Vec::new();
    let mut current = Vec::new();
    let mut events = Vec::new();
    let mut closed = false;
    for raw in unfolded(input)? {
        if raw.is_empty() {
            continue;
        }
        let line = parse_line(&raw)?;
        if line.name == "BEGIN" {
            if closed || stack.len() >= MAX_DEPTH {
                return Err(IcsImportError::Invalid);
            }
            let name = line.value.to_ascii_uppercase();
            if stack.is_empty() && name != "VCALENDAR" {
                return Err(IcsImportError::Invalid);
            }
            if name == "VEVENT" && (stack.len() != 1 || stack[0] != "VCALENDAR") {
                return Err(IcsImportError::Invalid);
            }
            stack.push(name);
        } else if line.name == "END" {
            let end = stack.pop().ok_or(IcsImportError::Invalid)?;
            if end != line.value.to_ascii_uppercase() {
                return Err(IcsImportError::Invalid);
            }
            if end == "VEVENT" {
                events.push(component(&current, floating_zone)?);
                current.clear();
                if events.len() > MAX_EVENTS {
                    return Err(IcsImportError::Limit);
                }
            }
            if stack.is_empty() {
                closed = true
            }
        } else if stack.len() == 2 && stack[1] == "VEVENT" {
            current.push(line)
        } else if stack.is_empty() {
            return Err(IcsImportError::Invalid);
        }
    }
    if !closed || !stack.is_empty() || events.is_empty() {
        return Err(IcsImportError::Invalid);
    }
    let uid = events[0].0.clone();
    let mut master = None;
    let mut exceptions = Vec::new();
    let mut seen = BTreeSet::new();
    for (other, event) in events {
        if other != uid {
            return Err(IcsImportError::Invalid);
        }
        if let Some(id) = &event.recurrence_id {
            if !seen.insert(id.occurrence_key()) {
                return Err(IcsImportError::Invalid);
            }
            exceptions.push(event)
        } else if master.replace(event).is_some() {
            return Err(IcsImportError::Invalid);
        }
    }
    Ok(ImportedIcsObject {
        uid,
        master,
        exceptions,
    })
}
#[cfg(test)]
mod test;
