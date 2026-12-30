use super::*;
use chrono::NaiveDate;
use rox_kms::SecretString;
fn fixture() -> (ICloudEndpoint, CalendarResource) {
    let collection = ICloudEndpoint::discovery()
        .resolve("/123/calendars/private/")
        .unwrap();
    let resource=CalendarResource{href:collection.resolve("/123/calendars/private/1.ics").unwrap(),etag:"\"strong1\"".into(),ical:"BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-APPLE-UNKNOWN:keep\r\nBEGIN:VEVENT\r\nUID:synthetic\r\nDTSTAMP:20270101T000000Z\r\nDTSTART:20270101T090000Z\r\nDTEND:20270101T100000Z\r\nSUMMARY;LANGUAGE=en:Old title\r\nX-CUSTOM;X-PARAM=raw:untouched\r\n folded\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\nDESCRIPTION:Alarm\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n".into()};
    (collection, resource)
}
fn day() -> EventTime {
    EventTime::AllDay {
        start_date: NaiveDate::from_ymd_opt(2027, 1, 2).unwrap(),
        end_date: NaiveDate::from_ymd_opt(2027, 1, 3).unwrap(),
    }
}
#[test]
fn patch_preserves_unknown_raw_lines_and_alarms() {
    let (_, resource) = fixture();
    let patched = patch_simple_ics(
        &resource.ical,
        &SimpleICloudPatch {
            title: Some("New, title".into()),
            time: Some(day()),
            ..Default::default()
        },
    )
    .unwrap();
    assert!(patched.contains("SUMMARY;LANGUAGE=en:New\\, title\r\n"));
    assert!(patched.contains("X-CUSTOM;X-PARAM=raw:untouched\r\n folded\r\n"));
    assert!(patched.contains(
        "BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\nDESCRIPTION:Alarm\r\nEND:VALARM\r\n"
    ));
    assert!(patched.contains("X-APPLE-UNKNOWN:keep\r\n"));
    assert!(patched.contains("DTSTART;VALUE=DATE:20270102"));
    assert!(!patched.contains("DTSTART:20270101T090000Z"));
}
#[test]
fn plans_require_strong_etags_and_do_not_handle_invites_or_recurring_objects() {
    let (collection, mut resource) = fixture();
    assert!(
        ConditionalWritePlan::update(collection.clone(), &resource, &SimpleICloudPatch::default())
            .is_ok()
    );
    resource.etag = "W/\"weak\"".into();
    assert!(ConditionalWritePlan::delete(collection.clone(), &resource).is_err());
    resource.etag = "\"strong\"".into();
    resource.ical = resource
        .ical
        .replace("UID:synthetic", "UID:synthetic\r\nRRULE:FREQ=DAILY");
    assert!(
        ConditionalWritePlan::update(collection.clone(), &resource, &SimpleICloudPatch::default())
            .is_err()
    );
    let (_, mut invitation) = fixture();
    invitation.ical = invitation.ical.replace(
        "UID:synthetic",
        "UID:synthetic\r\nATTENDEE:mailto:guest@example.test",
    );
    assert!(ConditionalWritePlan::delete(collection, &invitation).is_err());
}
#[test]
fn actual_built_requests_are_fixed_origin_and_conditional() {
    let (collection, resource) = fixture();
    let transport = ICloudCalDav::new().unwrap();
    let auth = ICloudCredentials::for_discovery(
        "apple@example.test".into(),
        SecretString::new("synthetic-app-password".into()),
    )
    .unwrap();
    let operation = Uuid::from_u128(42);
    let created = "2027-01-01T00:00:00Z".parse().unwrap();
    let event = SimpleICloudEvent {
        time: day(),
        title: "Private".into(),
        description: None,
        location: None,
    };
    let first =
        ConditionalWritePlan::create(collection.clone(), operation, created, &event).unwrap();
    let repeat =
        ConditionalWritePlan::create(collection.clone(), operation, created, &event).unwrap();
    assert_eq!(first.resource.href(), repeat.resource.href());
    assert_eq!(first.payload, repeat.payload);
    let create = transport.build_conditional_request(&first, &auth).unwrap();
    assert_eq!(create.method(), Method::PUT);
    assert_eq!(create.headers()["If-None-Match"], "*");
    assert_eq!(create.url().host_str(), Some("caldav.icloud.com"));
    assert!(create.headers().contains_key("Authorization"));
    let update = ConditionalWritePlan::update(
        collection.clone(),
        &resource,
        &SimpleICloudPatch {
            title: Some("New".into()),
            ..Default::default()
        },
    )
    .unwrap();
    let update = transport.build_conditional_request(&update, &auth).unwrap();
    assert_eq!(update.method(), Method::PUT);
    assert_eq!(update.headers()["If-Match"], "\"strong1\"");
    let deletion = ConditionalWritePlan::delete(collection, &resource).unwrap();
    let delete = transport
        .build_conditional_request(&deletion, &auth)
        .unwrap();
    assert_eq!(delete.method(), Method::DELETE);
    assert_eq!(delete.headers()["If-Match"], "\"strong1\"");
}
#[test]
fn readback_comparison_refuses_unexpected_content_and_accepts_line_folding() {
    let (_, resource) = fixture();
    assert!(same_payload(
        &resource.ical,
        &resource
            .ical
            .replace("\r\n folded", "folded")
            .replace("\r\n", "\n")
    ));
    assert!(!same_payload(
        &resource.ical,
        &resource.ical.replace("untouched", "changed")
    ));
}

#[test]
fn write_targets_are_direct_safe_ics_members_only() {
    let (collection, mut resource) = fixture();
    for suffix in [
        "nested/1.ics",
        "encoded%2F1.ics",
        "encoded%252F1.ics",
        "subfolder/",
    ] {
        resource.href = collection
            .resolve(&format!("{}{}", collection.0.path(), suffix))
            .unwrap();
        assert!(ConditionalWritePlan::delete(collection.clone(), &resource).is_err());
    }
}
