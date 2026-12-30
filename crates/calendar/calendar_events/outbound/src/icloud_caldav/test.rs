use super::*;
const MULTI_START: &str =
    r#"<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">"#;
const MULTI_END: &str = "</d:multistatus>";
fn root(child: &str) -> Node {
    xml::parse(format!("{MULTI_START}{child}{MULTI_END}").as_bytes()).unwrap()
}
#[test]
fn endpoint_policy_rejects_non_apple_or_ambiguous_authorities() {
    let origin = ICloudEndpoint::discovery();
    assert!(origin.resolve("/principal/").is_ok());
    assert!(
        origin
            .resolve("https://p42-caldav.icloud.com/123/calendars/")
            .is_ok()
    );
    for value in [
        "http://caldav.icloud.com/",
        "https://caldav.icloud.com.evil.example/",
        "https://evil.example/",
        "//evil.example/",
        "https://user@caldav.icloud.com/",
        "https://caldav.icloud.com:444/",
        "https://pfoo-caldav.icloud.com/",
        "https://caldav.icloud.com/?a=1",
        "https://127.0.0.1/",
        "/\\evil.example/",
    ] {
        assert!(origin.resolve(value).is_err(), "{value}");
    }
}
#[test]
fn namespace_aware_principal_and_calendar_list() {
    let origin = ICloudEndpoint::discovery();
    let principal = root(
        r#"<d:response><d:href>/</d:href><d:propstat><d:prop><d:current-user-principal><d:href>https://p42-caldav.icloud.com/123/principal/</d:href></d:current-user-principal></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>"#,
    );
    let principal = principal_href(&origin, &principal, DAV, b"current-user-principal").unwrap();
    assert!(
        principal
            .href()
            .starts_with("https://p42-caldav.icloud.com/")
    );
    let home = principal.resolve("/123/calendars/").unwrap();
    let list = root(
        r#"<d:response><d:href>/123/calendars/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
 <d:response><d:href>/123/calendars/private/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>Work &amp; Personal</d:displayname></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>"#,
    );
    let found = collections(&home, &list).unwrap();
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].display_name, "Work & Personal");
    assert_eq!(found[0].privileges, CalendarPrivileges::default());
}
#[test]
fn etag_ics_preserved_and_incomplete_never_signifies_deletion() {
    let collection = ICloudEndpoint::discovery()
        .resolve("/123/calendars/a/")
        .unwrap();
    let data = root(
        r#"<d:response><d:href>/123/calendars/a/1.ics</d:href><d:propstat><d:prop><d:getetag>&quot;v1&quot;</d:getetag><c:calendar-data>BEGIN:VCALENDAR
BEGIN:VEVENT
UID:synthetic-event
DTSTART;VALUE=DATE:20270101
RRULE:FREQ=DAILY;COUNT=3
SUMMARY:Lunch &amp; learn
X-UNKNOWN:test
END:VEVENT
END:VCALENDAR</c:calendar-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>"#,
    );
    let found = resources(&collection, &data).unwrap();
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].etag, "\"v1\"");
    assert!(found[0].ical.contains("UID:synthetic-event"));
    assert!(found[0].ical.contains("SUMMARY:Lunch & learn"));
    assert!(found[0].ical.contains("X-UNKNOWN:test"));
    let missing = root(
        r#"<d:response><d:href>/123/calendars/a/1.ics</d:href><d:status>HTTP/1.1 404 Not Found</d:status></d:response>"#,
    );
    assert!(matches!(
        resources(&collection, &missing),
        Err(CalDavError::Incomplete)
    ));
    let outside = root(
        r#"<d:response><d:href>/123/calendars/b/1.ics</d:href><d:propstat><d:prop><d:getetag>v1</d:getetag><c:calendar-data>data</c:calendar-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>"#,
    );
    assert!(resources(&collection, &outside).is_err());
}
#[test]
fn xml_dtd_external_entity_and_namespace_spoof_are_rejected() {
    let dtd=br#"<!DOCTYPE d:multistatus [<!ENTITY file SYSTEM "file:///etc/passwd">]><d:multistatus xmlns:d="DAV:">&file;</d:multistatus>"#;
    assert!(xml::parse(dtd).is_err());
    assert!(xml::parse(b"<multistatus xmlns='urn:spoof'/>").is_err());
    assert!(xml::parse(b"<d:multistatus xmlns:d='DAV:'>&unknown;</d:multistatus>").is_err());
    assert!(xml::parse(b"<d:multistatus xmlns:d='DAV:'><d:response>").is_err());
}

#[test]
fn privilege_set_is_explicit_and_never_guessed() {
    let response = root(
        r#"<d:response><d:href>/</d:href><d:propstat><d:prop><d:current-user-privilege-set><d:privilege><d:bind/></d:privilege><d:privilege><d:write-content/></d:privilege></d:current-user-privilege-set></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>"#,
    );
    let result =
        privileges(&successful_properties(response.child(DAV, b"response").unwrap()).unwrap());
    assert!(result.can_create && result.can_update && !result.can_delete);
    let aggregate = root(
        r#"<d:response><d:href>/</d:href><d:propstat><d:prop><d:current-user-privilege-set><d:privilege><d:write/></d:privilege></d:current-user-privilege-set></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>"#,
    );
    let result =
        privileges(&successful_properties(aggregate.child(DAV, b"response").unwrap()).unwrap());
    assert!(result.can_create && result.can_update && result.can_delete);
}

#[test]
fn only_explicit_read_404_or_410_is_missing() {
    assert_eq!(missing_status(StatusCode::NOT_FOUND), Ok(true));
    assert_eq!(missing_status(StatusCode::GONE), Ok(true));
    assert_eq!(missing_status(StatusCode::OK), Ok(false));
    assert_eq!(
        missing_status(StatusCode::UNAUTHORIZED),
        Err(CalDavError::ReauthRequired)
    );
    for status in [
        StatusCode::FORBIDDEN,
        StatusCode::MOVED_PERMANENTLY,
        StatusCode::INTERNAL_SERVER_ERROR,
        StatusCode::NO_CONTENT,
    ] {
        assert_eq!(missing_status(status), Err(CalDavError::Unavailable));
    }
}
