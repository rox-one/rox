use chrono::Duration;
use email_service_rpc::api::{UnreadableMailbox, UnreadableMailboxReason};

use super::*;

fn message(subject: Option<&str>, snippet: Option<&str>, at: DateTime<Utc>) -> RecentInboxMessage {
    RecentInboxMessage {
        inbox: "first@test.com".to_owned(),
        from: None,
        to: vec!["second@test.com".to_owned()],
        cc: Vec::new(),
        subject: subject.map(ToOwned::to_owned),
        snippet: snippet.map(ToOwned::to_owned),
        received_at: Some(at),
        labels: Vec::new(),
        body: None,
    }
}

fn unreadable() -> UnreadableMailbox {
    UnreadableMailbox {
        link_id: uuid::Uuid::now_v7(),
        reason: UnreadableMailboxReason::ProviderError,
    }
}

#[test]
fn sent_mail_counts_inside_the_window_and_names_no_address() {
    let until = Utc::now();
    let since = until - Duration::hours(24);
    let response = RecentInboxMessagesResponse {
        messages: vec![
            message(
                Some("Plan"),
                Some("Friday works"),
                until - Duration::hours(1),
            ),
            // The window is asked for in whole days, so older mail comes too.
            message(Some("Older"), None, since - Duration::hours(1)),
        ],
        unreadable_mailboxes: vec![unreadable()],
    };

    let traces = sent(response, since, until).expect("one mailbox answered");

    assert_eq!(traces.len(), 1);
    assert_eq!(traces[0].text, "Plan: Friday works");
    assert!(!traces[0].detail.contains('@'));
}

#[test]
fn mail_that_cannot_be_read_is_not_taken_for_silence() {
    let window = (Utc::now() - Duration::hours(1), Utc::now());
    let failed = RecentInboxMessagesResponse {
        messages: Vec::new(),
        unreadable_mailboxes: vec![unreadable()],
    };

    assert_eq!(sent(failed, window.0, window.1), None);
    let silent = RecentInboxMessagesResponse::default();
    assert_eq!(sent(silent, window.0, window.1), Some(Vec::new()));
}
