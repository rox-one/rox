use super::*;
const START: &str = "BEGIN:VCALENDAR\nVERSION:2.0\n";
const END: &str = "END:VCALENDAR\n";
fn parse(event: &str, zone: Option<Tz>) -> Result<ImportedIcsObject, IcsImportError> {
    parse_ics(&format!("{START}{event}{END}"), zone)
}
#[test]
fn all_day_exclusive_end_and_folded_escaped_text() {
    let object=parse("BEGIN:VEVENT\nUID:synthetic\nDTSTART;VALUE=DATE:20270101\nDTEND;VALUE=DATE:20270103\nSUMMARY:Lunch\\, team\n  planning\nDESCRIPTION:line1\\nline2\nEND:VEVENT\n",None).unwrap();
    let master = object.master.unwrap();
    assert_eq!(master.title.as_deref(), Some("Lunch, team planning"));
    assert_eq!(master.description.as_deref(), Some("line1\nline2"));
    match master.time.unwrap() {
        EventTime::AllDay {
            start_date,
            end_date,
        } => assert_eq!(end_date - start_date, Duration::days(2)),
        _ => panic!("expected all day"),
    }
}
#[test]
fn zone_utc_and_detached_exception_keys() {
    let object=parse("BEGIN:VEVENT\nUID:series\nDTSTART;TZID=America/New_York:20270312T090000\nDTEND;TZID=America/New_York:20270312T100000\nRRULE:FREQ=DAILY;COUNT=4\nEXDATE;TZID=America/New_York:20270313T090000\nEND:VEVENT\nBEGIN:VEVENT\nUID:series\nRECURRENCE-ID;TZID=America/New_York:20270314T090000\nDTSTART;TZID=America/New_York:20270314T110000\nDTEND;TZID=America/New_York:20270314T120000\nSUMMARY:Moved\nEND:VEVENT\n",None).unwrap();
    let master = object.master.unwrap();
    assert_eq!(master.recurrence_lines[1], "EXDATE:20270313T140000Z");
    assert_eq!(
        object.exceptions[0]
            .recurrence_id
            .as_ref()
            .unwrap()
            .occurrence_key(),
        "2027-03-14T13:00:00+00:00"
    );
    assert_eq!(object.exceptions[0].title.as_deref(), Some("Moved"));
}
#[test]
fn floating_time_requires_explicit_zone_and_custom_tz_fails_closed() {
    let raw = "BEGIN:VEVENT\nUID:one\nDTSTART:20270101T090000\nDURATION:PT1H\nEND:VEVENT\n";
    assert!(matches!(parse(raw, None), Err(IcsImportError::Unsupported)));
    assert!(parse(raw, Some(chrono_tz::Europe::Moscow)).is_ok());
    assert!(matches!(
        parse(
            "BEGIN:VEVENT\nUID:one\nDTSTART;TZID=Unknown/Custom:20270101T090000\nEND:VEVENT\n",
            None
        ),
        Err(IcsImportError::Unsupported)
    ));
    assert!(matches!(
        parse(
            "BEGIN:VEVENT\nUID:one\nDTSTART;TZID=America/New_York:20270314T023000\nEND:VEVENT\n",
            None
        ),
        Err(IcsImportError::Unsupported)
    ));
}
#[test]
fn cancelled_exception_may_omit_start_and_range_is_not_approximated() {
    let cancelled = parse(
        "BEGIN:VEVENT\nUID:one\nRECURRENCE-ID:20270101T090000Z\nSTATUS:CANCELLED\nEND:VEVENT\n",
        None,
    )
    .unwrap();
    assert!(cancelled.exceptions[0].time.is_none());
    assert!(matches!(
        parse(
            "BEGIN:VEVENT\nUID:one\nRECURRENCE-ID;RANGE=THISANDFUTURE:20270101T090000Z\nDTSTART:20270101T100000Z\nEND:VEVENT\n",
            None
        ),
        Err(IcsImportError::Unsupported)
    ));
}
#[test]
fn duplicate_uid_or_inconsistent_component_is_invalid() {
    assert!(
        parse(
            "BEGIN:VEVENT\nUID:one\nUID:two\nDTSTART:20270101T090000Z\nEND:VEVENT\n",
            None
        )
        .is_err()
    );
    assert!(
        parse_ics(
            "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:one\nEND:VCALENDAR",
            None
        )
        .is_err()
    );
}
