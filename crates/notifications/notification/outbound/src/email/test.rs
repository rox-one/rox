use super::*;
use rox_user_id::email::EmailStr;
use std::sync::Mutex;

const FROM: &str = "no-reply@rox.one";

fn sent_from(name: Option<&str>) -> String {
    from_header(FROM, from_display_name(name).as_deref())
}

#[test]
fn from_header_without_a_name_is_the_bare_address() {
    assert_eq!(sent_from(None), FROM);
    assert_eq!(sent_from(Some(" \r\n\t\"\\ ")), FROM);
}

#[test]
fn from_header_quotes_an_ascii_name_marked_as_via_macro() {
    assert_eq!(
        sent_from(Some("Alice Example")),
        r#""Alice Example (via Rox)" <no-reply@rox.one>"#
    );
}

#[test]
fn from_header_cannot_be_broken_out_of_by_the_name() {
    assert_eq!(
        sent_from(Some(
            "Alice \"Admin\" \\\r\nBcc: victim@example.com\" <x@example.com>"
        )),
        r#""Alice Admin Bcc: victim@example.com <x@example.com> (via Rox)" <no-reply@rox.one>"#
    );
}

#[test]
fn from_header_caps_the_name() {
    let header = sent_from(Some(&"x".repeat(100)));
    assert_eq!(
        header,
        format!("\"{} (via Rox)\" <no-reply@rox.one>", "x".repeat(64))
    );
}

#[test]
fn from_header_encodes_a_non_ascii_name() {
    assert_eq!(
        sent_from(Some("José")),
        "=?UTF-8?Q?Jos=C3=A9_=28via_Rox=29?= <no-reply@rox.one>"
    );
}

#[test]
fn from_header_splits_a_long_non_ascii_name_into_short_encoded_words() {
    let header = sent_from(Some(&"é".repeat(64)));
    let (words, address) = header.rsplit_once(' ').unwrap();
    assert_eq!(address, "<no-reply@rox.one>");

    let words: Vec<&str> = words.split(' ').collect();
    assert!(words.len() > 1);
    for word in &words {
        assert!(word.len() <= 75, "{word} is too long");
        assert!(word.starts_with("=?UTF-8?Q?") && word.ends_with("?="));
        // No character is split across words.
        assert!(!word.ends_with("=C3?="));
    }
    let text: String = words
        .iter()
        .map(|word| &word["=?UTF-8?Q?".len()..word.len() - "?=".len()])
        .collect();
    assert_eq!(text, format!("{}_=28via_Rox=29", "=C3=A9".repeat(64)));
}

#[test]
fn tag_value_keeps_only_characters_ses_accepts() {
    assert_eq!(tag_value("invite_to_team"), "invite_to_team");
    assert_eq!(
        tag_value("email-digest-notification"),
        "email-digest-notification"
    );
    assert_eq!(tag_value("a.b c:d"), "a_b_c_d");
    assert_eq!(tag_value(&"x".repeat(300)).len(), 256);
}

/// The parts of an [`OutgoingEmail`] the adapter decides.
#[derive(Debug, PartialEq, Eq)]
struct Sent {
    from: String,
    to: String,
    reply_to: Option<String>,
    text_body: Option<String>,
    tracking: Option<(String, String)>,
}

#[derive(Default)]
struct RecordingEmailService {
    sent: Mutex<Vec<Sent>>,
}

impl EmailServiceOps for RecordingEmailService {
    async fn send_email(&self, email: &OutgoingEmail<'_>) -> Result<(), Report> {
        self.sent.lock().unwrap().push(Sent {
            from: from_header(email.from, email.from_name.as_deref()),
            to: email.to.to_owned(),
            reply_to: email.reply_to.map(str::to_owned),
            text_body: email.text_body.map(str::to_owned),
            tracking: email.tracking.as_ref().map(|tracking| {
                (
                    tracking.configuration_set.to_owned(),
                    tracking.notification_type.clone(),
                )
            }),
        });
        Ok(())
    }
}

fn recipient() -> RoxUserIdStr<'static> {
    RoxUserIdStr::try_from_email("bob@example.com").unwrap()
}

#[tokio::test]
async fn sends_on_behalf_of_the_named_sender_with_a_text_part() {
    let adapter = EmailAdapter::new(RecordingEmailService::default(), FROM.to_string(), None);
    let content = EmailContent {
        text: Some("Join us".to_string()),
        from_name: Some("Alice Example".to_string()),
        reply_to: Some(EmailStr::try_from("alice@example.com".to_string()).unwrap()),
        ..EmailContent::new("Subject".to_string(), "<p>Join us</p>".to_string())
    };

    adapter
        .send_email(recipient(), "invite_to_team", &content)
        .await
        .unwrap();

    assert_eq!(
        *adapter.email_service.sent.lock().unwrap(),
        [Sent {
            from: r#""Alice Example (via Rox)" <no-reply@rox.one>"#.to_string(),
            to: "bob@example.com".to_string(),
            reply_to: Some("alice@example.com".to_string()),
            text_body: Some("Join us".to_string()),
            tracking: None,
        }]
    );
}

#[tokio::test]
async fn sends_html_only_emails_from_macro_and_tracks_them_when_configured() {
    let adapter = EmailAdapter::new(
        RecordingEmailService::default(),
        FROM.to_string(),
        Some("notifications".to_string()),
    );
    let content = EmailContent::new("Subject".to_string(), "<p>Hi</p>".to_string());

    adapter
        .send_email(recipient(), "channel_invite", &content)
        .await
        .unwrap();

    assert_eq!(
        *adapter.email_service.sent.lock().unwrap(),
        [Sent {
            from: FROM.to_string(),
            to: "bob@example.com".to_string(),
            reply_to: None,
            text_body: None,
            tracking: Some(("notifications".to_string(), "channel_invite".to_string())),
        }]
    );
}

#[test]
fn email_content_queued_before_the_optional_fields_still_reads() {
    let content: EmailContent =
        serde_json::from_str(r#"{"subject": "Subject", "body": "<p>Hi</p>"}"#).unwrap();

    assert_eq!(content.subject, "Subject");
    assert!(content.text.is_none());
    assert!(content.from_name.is_none());
    assert!(content.reply_to.is_none());
}

/// An SMTP server for one connection that answers the recipient with `rcpt_reply`.
/// Returns its port and, once the connection ends, everything the client sent.
fn smtp_server(rcpt_reply: &'static str) -> (u16, std::thread::JoinHandle<String>) {
    use std::io::{BufRead, BufReader, Write as _};

    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let server = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut lines = BufReader::new(stream.try_clone().unwrap()).lines();
        let mut received = String::new();
        let mut in_data = false;
        stream.write_all(b"220 ready\r\n").unwrap();
        while let Some(Ok(line)) = lines.next() {
            received.push_str(&line);
            received.push('\n');
            let reply = match line.split([' ', ':']).next().unwrap_or_default() {
                "." => {
                    in_data = false;
                    "250 taken"
                }
                _ if in_data => continue,
                "EHLO" => "250-test\r\n250 AUTH PLAIN",
                "AUTH" => "235 welcome",
                "RCPT" => rcpt_reply,
                "DATA" => {
                    in_data = true;
                    "354 go on"
                }
                "QUIT" => "221 bye",
                _ => "250 ok",
            };
            if stream.write_all(format!("{reply}\r\n").as_bytes()).is_err() {
                break;
            }
        }
        received
    });
    (port, server)
}

async fn send_over_smtp(port: u16) -> Result<Uuid, Report> {
    let relay = ses_client::SmtpConfig::with_login(
        Some("127.0.0.1"),
        port,
        Some("user"),
        Some("key"),
        Some("none"),
    )
    .unwrap();
    let send_key = Uuid::now_v7();
    let content = EmailContent {
        text: Some("Text part".to_string()),
        from_name: Some("Alice Example".to_string()),
        reply_to: Some(EmailStr::try_from("alice@example.com".to_string()).unwrap()),
        send_key: Some(send_key),
        ..EmailContent::new("The subject".to_string(), "<p>HTML part</p>".to_string())
    };
    EmailAdapter::new(EmailTransport::Smtp(relay), FROM.to_string(), None)
        .send_email(recipient(), "invite_to_team", &content)
        .await?;
    Ok(send_key)
}

#[tokio::test]
async fn every_part_of_an_email_reaches_the_smtp_relay() {
    let (port, server) = smtp_server("250 ok");

    let send_key = send_over_smtp(port).await.unwrap();

    let received = server.join().unwrap();
    for part in [
        "RCPT TO:<bob@example.com>",
        "<no-reply@rox.one>",
        "Reply-To: alice@example.com",
        "Subject: The subject",
        "Text part",
        "<p>HTML part</p>",
        &format!("Resend-Idempotency-Key: {send_key}"),
    ] {
        assert!(received.contains(part), "{part} is missing in {received}");
    }
}

#[tokio::test]
async fn a_refusal_names_the_reason_and_hides_the_recipient() {
    let (port, _server) = smtp_server("550 no mailbox Bob@Example.com here");

    let error = format!("{:?}", send_over_smtp(port).await.unwrap_err());

    assert!(error.contains("no mailbox <address> here"), "{error}");
    assert!(!error.to_lowercase().contains("bob@"), "{error}");
}
