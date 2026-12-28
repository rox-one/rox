use super::*;

fn names(query: &str) -> Vec<String> {
    matching(query).into_iter().map(|app| app.name).collect()
}

#[test]
fn a_search_finds_the_mail_and_calendars_rox_syncs() {
    assert_eq!(names("Gmail"), ["Gmail"]);
    assert_eq!(names("google mail"), ["Gmail"]);
    assert_eq!(names("Gmail inbox"), ["Gmail"]);
    assert_eq!(names("outlook"), ["Outlook"]);
    assert_eq!(names("microsoft_outlook"), ["Outlook"]);
    assert_eq!(names("Google Calendar"), ["Google Calendar"]);
    assert_eq!(names("email"), ["Gmail", "Outlook"]);
    assert_eq!(names("calendar"), ["Google Calendar", "Outlook Calendar"]);
}

#[test]
fn a_search_for_another_app_finds_none() {
    for query in ["Google", "Google Drive", "Mailchimp", "Linear", " ", ""] {
        assert!(matching(query).is_empty(), "{query}");
    }
}

#[test]
fn a_slug_is_matched_whole() {
    assert_eq!(by_slug("gmail").unwrap().name, "Gmail");
    assert_eq!(by_slug("microsoft_outlook").unwrap().name, "Outlook");
    assert_eq!(by_slug("google"), None);
    assert_eq!(by_slug("hiver"), None);
}
