//! Bounded owner-only RFC5545 projection of the independent CalDAV cache.
//! This is deliberately separate from legacy email-backed event and outbox IDs.
use calendar_events_core::{
    ics_import::{IcsImportError, ImportedIcsEvent, ImportedIcsObject, parse_ics},
    independent_connection::{IndependentConnectionError as Error, IndependentConnectionScope},
    models::{EventStart, EventStatus, EventTime},
};
use chrono::{DateTime, Duration, NaiveDate, Utc};
use chrono_tz::Tz;
use futures::TryStreamExt;
use rrule::RRuleSet;
use sqlx::PgPool;
use std::collections::{BTreeMap, BTreeSet};
use uuid::Uuid;
const MAX_OCCURRENCES: u16 = 4096;
const MAX_RESOURCES: i64 = 2000;
const MAX_OUTPUT: usize = 10_000;

/// User-requested absolute and local date windows, both exclusive at end.
#[derive(Clone, Copy)]
pub struct ICloudProjectionRange {
    /// Inclusive absolute instant.
    pub starts_at: DateTime<Utc>,
    /// Exclusive absolute instant.
    pub ends_at: DateTime<Utc>,
    /// Inclusive all-day date in the viewer's selected calendar zone.
    pub start_date: NaiveDate,
    /// Exclusive all-day date.
    pub end_date: NaiveDate,
}
impl ICloudProjectionRange {
    fn validate(&self) -> Result<(), IcsImportError> {
        if self.ends_at <= self.starts_at
            || self.end_date <= self.start_date
            || self.ends_at - self.starts_at > Duration::days(366)
            || self.end_date - self.start_date > Duration::days(366)
        {
            return Err(IcsImportError::Limit);
        }
        Ok(())
    }
    fn overlaps(&self, time: &EventTime) -> bool {
        match time {
            EventTime::AllDay {
                start_date,
                end_date,
            } => *start_date < self.end_date && *end_date > self.start_date,
            EventTime::Timed {
                starts_at, ends_at, ..
            } => {
                if starts_at == ends_at {
                    *starts_at >= self.starts_at && *starts_at < self.ends_at
                } else {
                    *starts_at < self.ends_at && *ends_at > self.starts_at
                }
            }
        }
    }
}
/// An owner-only occurrence, never an externally writable or shareable legacy event.
pub struct ICloudOccurrence {
    /// UID within source collection.
    pub uid: String,
    /// Original RFC5545 occurrence key, stable for moved instances.
    pub key: String,
    /// Display span.
    pub time: EventTime,
    /// Owner-visible title.
    pub title: Option<String>,
    /// Owner-visible description.
    pub description: Option<String>,
    /// Owner-visible location.
    pub location: Option<String>,
    /// Confirmed/tentative state (cancelled occurrences are not emitted).
    pub status: EventStatus,
}
fn time_start(time: &EventTime) -> EventStart {
    match time {
        EventTime::Timed { starts_at, .. } => EventStart::Timed(*starts_at),
        EventTime::AllDay { start_date, .. } => EventStart::AllDay(*start_date),
    }
}
fn with_start(master: &EventTime, start: &EventStart) -> Result<EventTime, IcsImportError> {
    match (master, start) {
        (
            EventTime::Timed {
                starts_at,
                ends_at,
                time_zone,
            },
            EventStart::Timed(next),
        ) => Ok(EventTime::Timed {
            starts_at: *next,
            ends_at: next
                .checked_add_signed(*ends_at - *starts_at)
                .ok_or(IcsImportError::Limit)?,
            time_zone: time_zone.clone(),
        }),
        (
            EventTime::AllDay {
                start_date,
                end_date,
            },
            EventStart::AllDay(next),
        ) => Ok(EventTime::AllDay {
            start_date: *next,
            end_date: next
                .checked_add_signed(*end_date - *start_date)
                .ok_or(IcsImportError::Limit)?,
        }),
        _ => Err(IcsImportError::Invalid),
    }
}
fn master_starts(
    master: &ImportedIcsEvent,
    range: ICloudProjectionRange,
) -> Result<Vec<EventStart>, IcsImportError> {
    let Some(time) = &master.time else {
        return Ok(vec![]);
    };
    if master.recurrence_lines.is_empty() {
        return Ok(vec![time_start(time)]);
    }
    let duration = match time {
        EventTime::Timed {
            starts_at,
            ends_at,
            time_zone,
        } => {
            let span = *ends_at - *starts_at;
            // Multi-day timed spans across DST require nominal-duration expansion,
            // not the fixed elapsed-duration MVP. Fail closed, preserve raw ICS.
            if time_zone.is_some() && span >= Duration::days(1) {
                return Err(IcsImportError::Unsupported);
            }
            span
        }
        EventTime::AllDay {
            start_date,
            end_date,
        } => *end_date - *start_date,
    };
    if duration > Duration::days(366 * 5) {
        return Err(IcsImportError::Limit);
    }
    let margin = duration + Duration::days(1);
    let (begin, end) = match time {
        EventTime::AllDay { .. } => (
            range
                .start_date
                .and_hms_opt(0, 0, 0)
                .ok_or(IcsImportError::Invalid)?
                .and_utc(),
            range
                .end_date
                .and_hms_opt(0, 0, 0)
                .ok_or(IcsImportError::Invalid)?
                .and_utc(),
        ),
        _ => (range.starts_at, range.ends_at),
    };
    let begin = begin
        .checked_sub_signed(margin)
        .ok_or(IcsImportError::Limit)?;
    let end = end
        .checked_add_signed(margin)
        .ok_or(IcsImportError::Limit)?;
    let raw = format!(
        "{}\n{}",
        master
            .recurrence_start
            .as_deref()
            .ok_or(IcsImportError::Invalid)?,
        master.recurrence_lines.join("\n")
    );
    let rules = raw
        .parse::<RRuleSet>()
        .map_err(|_| IcsImportError::Unsupported)?
        .after(begin.with_timezone(&rrule::Tz::UTC))
        .before(end.with_timezone(&rrule::Tz::UTC))
        .all(MAX_OCCURRENCES);
    if rules.limited {
        return Err(IcsImportError::Limit);
    }
    Ok(rules
        .dates
        .into_iter()
        .map(|dt| match time {
            EventTime::AllDay { .. } => EventStart::AllDay(dt.date_naive()),
            _ => EventStart::Timed(dt.with_timezone(&Utc)),
        })
        .collect())
}
fn occurrence(
    uid: &str,
    key: String,
    time: EventTime,
    master: Option<&ImportedIcsEvent>,
    event: Option<&ImportedIcsEvent>,
) -> Option<ICloudOccurrence> {
    let status = event
        .and_then(|e| e.status)
        .or_else(|| master.and_then(|m| m.status))
        .unwrap_or(EventStatus::Confirmed);
    if status == EventStatus::Cancelled {
        return None;
    }
    Some(ICloudOccurrence {
        uid: uid.to_owned(),
        key,
        time,
        title: event
            .and_then(|e| e.title.clone())
            .or_else(|| master.and_then(|m| m.title.clone())),
        description: event
            .and_then(|e| e.description.clone())
            .or_else(|| master.and_then(|m| m.description.clone())),
        location: event
            .and_then(|e| e.location.clone())
            .or_else(|| master.and_then(|m| m.location.clone())),
        status,
    })
}
/// Expand one UID into the bounded window, applying detached overrides by their
/// original recurrence ID (including moved occurrences from outside the window).
/// Unsupported rules/limits yield an explicit error, never a partial series.
pub fn expand_object(
    object: &ImportedIcsObject,
    range: ICloudProjectionRange,
) -> Result<Vec<ICloudOccurrence>, IcsImportError> {
    range.validate()?;
    if object.master.as_ref().and_then(|m| m.status) == Some(EventStatus::Cancelled) {
        return Ok(vec![]);
    }
    let mut exceptions = BTreeMap::new();
    for exception in &object.exceptions {
        let id = exception
            .recurrence_id
            .as_ref()
            .ok_or(IcsImportError::Invalid)?;
        if let Some(master) = object.master.as_ref().and_then(|m| m.time.as_ref()) {
            if !matches!(
                (master, id),
                (EventTime::Timed { .. }, EventStart::Timed(_))
                    | (EventTime::AllDay { .. }, EventStart::AllDay(_))
            ) {
                return Err(IcsImportError::Invalid);
            }
        }
        if exceptions.insert(id.occurrence_key(), exception).is_some() {
            return Err(IcsImportError::Invalid);
        }
    }
    let mut result = Vec::new();
    let mut represented = BTreeSet::new();
    if let Some(master) = object.master.as_ref() {
        let time = master.time.as_ref().ok_or(IcsImportError::Invalid)?;
        for start in master_starts(master, range)? {
            let key = start.occurrence_key();
            if !represented.insert(key.clone()) {
                continue;
            }
            let exception = exceptions.get(&key).copied();
            if exception.and_then(|e| e.status) == Some(EventStatus::Cancelled) {
                continue;
            }
            let actual = match exception {
                Some(e) => e.time.clone().ok_or(IcsImportError::Invalid)?,
                None => with_start(time, &start)?,
            };
            if range.overlaps(&actual) {
                if let Some(item) = occurrence(&object.uid, key, actual, Some(master), exception) {
                    result.push(item)
                }
            }
        }
    }
    for (key, exception) in exceptions {
        if represented.contains(&key) || exception.status == Some(EventStatus::Cancelled) {
            continue;
        }
        let time = exception.time.clone().ok_or(IcsImportError::Invalid)?;
        if range.overlaps(&time) {
            if let Some(item) = occurrence(
                &object.uid,
                key,
                time,
                object.master.as_ref(),
                Some(exception),
            ) {
                result.push(item)
            }
        }
    }
    if result.len() > MAX_OCCURRENCES as usize {
        return Err(IcsImportError::Limit);
    }
    Ok(result)
}
/// Read-only source identity: no legacy calendar event ID or edit capability.
pub struct ICloudProjectedResource {
    /// Exact local collection.
    pub collection_id: Uuid,
    /// Validated provider resource href; use only for owner-side source identity.
    pub resource_href: String,
    /// Opaque local resource ID; never send provider href to edit API.
    pub resource_id: Uuid,
    /// Cached exact provider ETag; write endpoint requires this observed ETag.
    pub etag: String,
    /// Whether content is an eligible simple object (advisory; writes repeat checks).
    pub writable_simple: bool,
    /// Occurrences for this resource and requested window.
    pub occurrences: Vec<ICloudOccurrence>,
}
/// Bounded owner-only view. Unsupported resource count is explicit; nothing
/// silently looks like a complete calendar if some objects could not be parsed.
pub struct ICloudProjectionPage {
    /// Readable resource projections.
    pub resources: Vec<ICloudProjectedResource>,
    /// Objects skipped because parsing or recurrence was unsupported/invalid.
    pub unreadable_resources: u32,
}
/// Query the independent cache, not the legacy calendar catalog.
pub struct PgICloudProjection(pub PgPool);
impl PgICloudProjection {
    /// Project selected current-generation resources, for the exact owner only.
    /// No organization, inbox delegation, team share or agent route may call this
    /// without the real person's authenticated actor.
    pub async fn list(
        &self,
        scope: &IndependentConnectionScope,
        range: ICloudProjectionRange,
        floating_zone: Option<Tz>,
    ) -> Result<ICloudProjectionPage, Error> {
        scope.validate()?;
        range.validate().map_err(|_| Error::Invalid)?;
        let mut rows=sqlx::query_as::<_,(Uuid,String,String,Uuid,String,String)>(r#"
       SELECT k.id,r.href,r.ical,r.id,r.etag,k.href FROM calendar_independent_resources r
       JOIN calendar_independent_collections k ON k.id=r.collection_id
       JOIN calendar_independent_connections c ON c.id=k.connection_id AND r.connection_generation=c.generation
       JOIN "User" u ON u.id=c.owner_user_id AND u.rox_user_id=c.owner_uuid
       WHERE c.id=$1 AND c.owner_uuid=$2 AND c.owner_user_id=$3 AND c.generation=$4
          AND c.status='active' AND c.provider='icloud_caldav' AND k.selected AND NOT COALESCE(u."isAgent",false)
       ORDER BY k.id,r.href LIMIT $5
    "#).bind(scope.connection).bind(scope.owner).bind(&scope.actor).bind(scope.generation).bind(MAX_RESOURCES+1).fetch(&self.0);
        let mut page = ICloudProjectionPage {
            resources: vec![],
            unreadable_resources: 0,
        };
        let mut count = 0i64;
        let mut output = 0usize;
        let mut output_bytes = 0usize;
        while let Some((collection_id, resource_href, raw, resource_id, etag, _collection_href)) =
            rows.try_next().await.map_err(|_| Error::Unavailable)?
        {
            count += 1;
            if count > MAX_RESOURCES {
                return Err(Error::Unavailable);
            }
            match parse_ics(&raw, floating_zone).and_then(|object| expand_object(&object, range)) {
                Ok(occurrences) => {
                    output = output
                        .checked_add(occurrences.len())
                        .ok_or(Error::Unavailable)?;
                    if output > MAX_OUTPUT {
                        return Err(Error::Unavailable);
                    }
                    for item in &occurrences {
                        output_bytes = output_bytes.saturating_add(
                            item.uid.len()
                                + item.key.len()
                                + item.title.as_ref().map_or(0, String::len)
                                + item.description.as_ref().map_or(0, String::len)
                                + item.location.as_ref().map_or(0, String::len),
                        );
                    }
                    if output_bytes > 8 * 1024 * 1024 {
                        return Err(Error::Unavailable);
                    }
                    if !occurrences.is_empty() {
                        page.resources.push(ICloudProjectedResource {
                            collection_id,
                            #[cfg(feature = "icloud-write")]
                            writable_simple: super::icloud_caldav::writes::supports_simple_write(
                                &_collection_href,
                                &resource_href,
                                &etag,
                                &raw,
                            ),
                            #[cfg(not(feature = "icloud-write"))]
                            writable_simple: false,
                            resource_href,
                            resource_id,
                            etag,
                            occurrences,
                        })
                    }
                }
                Err(_) => page.unreadable_resources = page.unreadable_resources.saturating_add(1),
            }
        }
        drop(rows);
        // A disconnected or replaced owner scope must not return a stale page.
        let current:bool=sqlx::query_scalar(r#"SELECT EXISTS(SELECT 1 FROM calendar_independent_connections c JOIN "User" u ON u.id=c.owner_user_id AND u.rox_user_id=c.owner_uuid WHERE c.id=$1 AND c.owner_uuid=$2 AND c.owner_user_id=$3 AND c.generation=$4 AND c.status='active' AND c.provider='icloud_caldav' AND NOT COALESCE(u."isAgent",false))"#).bind(scope.connection).bind(scope.owner).bind(&scope.actor).bind(scope.generation).fetch_one(&self.0).await.map_err(|_|Error::Unavailable)?;
        if !current {
            return Err(Error::Changed);
        }
        Ok(page)
    }
}
#[cfg(test)]
mod test;
