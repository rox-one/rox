use super::*;
fn time(value: &str) -> DateTime<Utc> {
    value.parse().unwrap()
}
fn date(value: &str) -> NaiveDate {
    value.parse().unwrap()
}
fn range() -> ICloudProjectionRange {
    ICloudProjectionRange {
        starts_at: time("2027-03-12T00:00:00Z"),
        ends_at: time("2027-03-17T00:00:00Z"),
        start_date: date("2027-03-12"),
        end_date: date("2027-03-17"),
    }
}
#[test]
fn recurrence_uses_iana_dst_exdate_and_moved_exception() {
    let raw = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:series\nDTSTART;TZID=America/New_York:20270312T090000\nDTEND;TZID=America/New_York:20270312T100000\nRRULE:FREQ=DAILY;COUNT=4\nEXDATE;TZID=America/New_York:20270313T090000\nSUMMARY:Master\nEND:VEVENT\nBEGIN:VEVENT\nUID:series\nRECURRENCE-ID;TZID=America/New_York:20270314T090000\nDTSTART;TZID=America/New_York:20270314T110000\nDTEND;TZID=America/New_York:20270314T120000\nSUMMARY:Moved\nEND:VEVENT\nEND:VCALENDAR";
    let parsed = parse_ics(raw, None).unwrap();
    let events = expand_object(&parsed, range()).unwrap();
    assert_eq!(events.len(), 3);
    let moved = events
        .iter()
        .find(|e| e.title.as_deref() == Some("Moved"))
        .unwrap();
    assert_eq!(moved.key, "2027-03-14T13:00:00+00:00");
    assert_eq!(
        time_start(&moved.time),
        EventStart::Timed(time("2027-03-14T15:00:00Z"))
    );
    assert!(
        events
            .iter()
            .any(|e| time_start(&e.time) == EventStart::Timed(time("2027-03-15T13:00:00Z")))
    );
}
#[test]
fn all_day_recurrence_and_cancelled_exception() {
    let raw = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:series\nDTSTART;VALUE=DATE:20270312\nDTEND;VALUE=DATE:20270314\nRRULE:FREQ=DAILY;COUNT=3\nSUMMARY:All day\nEND:VEVENT\nBEGIN:VEVENT\nUID:series\nRECURRENCE-ID;VALUE=DATE:20270313\nSTATUS:CANCELLED\nEND:VEVENT\nEND:VCALENDAR";
    let events = expand_object(&parse_ics(raw, None).unwrap(), range()).unwrap();
    assert_eq!(events.len(), 2);
    assert!(events.iter().all(|e|matches!(&e.time,EventTime::AllDay{start_date,end_date} if *end_date-*start_date==Duration::days(2))));
}
#[test]
fn detached_moved_into_range_retained_and_limit_never_partial() {
    let raw = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:series\nDTSTART:20270101T090000Z\nRRULE:FREQ=DAILY;COUNT=2\nEND:VEVENT\nBEGIN:VEVENT\nUID:series\nRECURRENCE-ID:20270101T090000Z\nDTSTART:20270312T120000Z\nEND:VEVENT\nEND:VCALENDAR";
    let events = expand_object(&parse_ics(raw, None).unwrap(), range()).unwrap();
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].key, "2027-01-01T09:00:00+00:00");
    let dense = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:dense\nDTSTART:20270312T000000Z\nRRULE:FREQ=SECONDLY\nEND:VEVENT\nEND:VCALENDAR";
    assert!(matches!(
        expand_object(&parse_ics(dense, None).unwrap(), range()),
        Err(IcsImportError::Limit | IcsImportError::Unsupported)
    ));
}
