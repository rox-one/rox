use axum::http::HeaderValue;

use super::super::{
    InMemoryInboundStore, InboundMailboxRecord, NO_SENDER_ADDRESS, StoredInboundMessage,
    compute_inbound_signature, parse_safe_mime,
};
use super::*;
use crate::composition::api::PgInboundStore;
use rox_db_migrator::ROX_DB_MIGRATIONS;
use rox_user_id::handle::MailboxHandle;
use std::sync::Arc;
use uuid::Uuid;

const SECRET: &str = "test-secret";
const NOW: i64 = 1_760_000_000;
const LETTER: &str = "From: Sender <sender@example.com>\r\nTo: bob@rox.one\r\n\
    Subject: Hello\r\nMessage-ID: <1@example.com>\r\n\r\ntext\r\n";

struct Edge {
    store: Arc<InMemoryInboundStore>,
    processor: InboundEmailProcessor,
    bob: Uuid,
}

impl Edge {
    fn new() -> Self {
        let store = Arc::new(InMemoryInboundStore::new());
        let bob = Uuid::now_v7();
        store.register_mailbox(InboundMailboxRecord::new(
            bob,
            &handle("bob"),
            true,
            true,
            false,
        ));
        let processor = InboundEmailProcessor::new(
            store.clone(),
            store.clone(),
            Some(SECRET.to_owned()),
            Some("internal-key".to_owned()),
        );
        Self {
            store,
            processor,
            bob,
        }
    }

    async fn deliver(
        &self,
        from: &str,
        to: &str,
        source: &[u8],
    ) -> Result<InboundEmailResponse, InboundEmailError> {
        let headers = signed(&envelope(from, to, source), NOW);
        receive(&self.processor, &headers, Body::from(source.to_vec()), NOW).await
    }

    async fn delivered(&self, from: &str, source: &[u8]) -> StoredInboundMessage {
        self.deliver(from, "bob@rox.one", source).await.unwrap();
        self.store.messages_for_account(self.bob).pop().unwrap()
    }
}

fn handle(name: &str) -> MailboxHandle {
    MailboxHandle::parse_issued(name).unwrap()
}

fn envelope(from: &str, to: &str, source: &[u8]) -> RawMailEnvelope {
    RawMailEnvelope {
        from: from.to_owned(),
        to: to.to_owned(),
        sha256: hex_encode(&Sha256::digest(source).into_iter().collect::<Vec<u8>>()),
    }
}

fn signed(envelope: &RawMailEnvelope, at: i64) -> HeaderMap {
    let envelope = STANDARD.encode(serde_json::to_vec(envelope).unwrap());
    let signature = compute_inbound_signature(
        SECRET,
        at,
        format!("{SIGNATURE_CONTEXT}{envelope}").as_bytes(),
    );
    let mut headers = HeaderMap::new();
    for (name, value) in [
        (ROX_INBOUND_ENVELOPE_HEADER, envelope),
        (ROX_INBOUND_TIMESTAMP_HEADER, at.to_string()),
        (ROX_INBOUND_SIGNATURE_HEADER, signature),
    ] {
        headers.insert(name, HeaderValue::from_str(&value).unwrap());
    }
    headers
}

#[tokio::test]
async fn a_letter_is_delivered_once() {
    let edge = Edge::new();
    let first = edge
        .deliver("sender@example.com", "bob@rox.one", LETTER.as_bytes())
        .await
        .unwrap();
    // The sender's next attempt passes other servers.
    let again = format!("Received: from elsewhere\r\n{LETTER}");
    let second = edge
        .deliver("sender@example.com", "bob@rox.one", again.as_bytes())
        .await
        .unwrap();

    assert!(first.accepted && !first.deduplicated);
    assert!(second.accepted && second.deduplicated);
    let [message] = &edge.store.messages_for_account(edge.bob)[..] else {
        panic!("one message");
    };
    assert_eq!(message.subject, "Hello");
    assert_eq!(message.envelope_from, "sender@example.com");
    assert_eq!(message.text_body.as_deref().map(str::trim), Some("text"));
}

#[tokio::test]
async fn an_unproven_caller_is_refused() {
    let edge = Edge::new();
    let good = signed(
        &envelope("a@example.com", "bob@rox.one", LETTER.as_bytes()),
        NOW,
    );

    let mut other_recipient = good.clone();
    let forged = envelope("a@example.com", "alice@rox.one", LETTER.as_bytes());
    let forged = STANDARD.encode(serde_json::to_vec(&forged).unwrap());
    other_recipient.insert(
        ROX_INBOUND_ENVELOPE_HEADER,
        HeaderValue::from_str(&forged).unwrap(),
    );

    // Signed for the other route, which signs the body alone.
    let mut other_route = good.clone();
    let body_signature = compute_inbound_signature(SECRET, NOW, LETTER.as_bytes());
    other_route.insert(
        ROX_INBOUND_SIGNATURE_HEADER,
        HeaderValue::from_str(&body_signature).unwrap(),
    );

    let mut internal_key = HeaderMap::new();
    internal_key.insert(
        rox_authorization_inbound::INTERNAL_API_KEY_HEADER,
        HeaderValue::from_static("internal-key"),
    );

    for (headers, at, expected) in [
        (other_recipient, NOW, InboundEmailError::InvalidSignature),
        (other_route, NOW, InboundEmailError::InvalidSignature),
        (internal_key, NOW, InboundEmailError::Unauthorized),
        (HeaderMap::new(), NOW, InboundEmailError::Unauthorized),
        (good, NOW + 301, InboundEmailError::ReplayDetected),
    ] {
        let result = receive(&edge.processor, &headers, Body::from(LETTER), at).await;
        assert_eq!(result.unwrap_err(), expected);
    }
    assert_eq!(edge.store.total_message_count(), 0);
}

#[tokio::test]
async fn a_cut_or_oversized_body_is_refused() {
    let edge = Edge::new();
    let mut headers = signed(
        &envelope("a@example.com", "bob@rox.one", LETTER.as_bytes()),
        NOW,
    );
    let cut = receive(&edge.processor, &headers, Body::from(&LETTER[..40]), NOW).await;
    assert_eq!(cut.unwrap_err(), InboundEmailError::IncompleteBody);

    headers.insert(CONTENT_LENGTH, HeaderValue::from(MAX_RAW_MIME_BYTES + 1));
    let oversized = receive(&edge.processor, &headers, Body::from(LETTER), NOW).await;
    assert_eq!(oversized.unwrap_err(), InboundEmailError::MessageTooLarge);
    assert_eq!(edge.store.total_message_count(), 0);
}

#[tokio::test]
async fn an_address_that_receives_sign_in_codes_keeps_its_route() {
    let edge = Edge::new();
    edge.store.register_sign_in_address(&handle("bob"));
    let codes = edge
        .deliver("a@example.com", "bob@rox.one", LETTER.as_bytes())
        .await;
    assert_eq!(codes.unwrap_err(), InboundEmailError::AddressKeepsRoute);
    assert_eq!(edge.store.total_message_count(), 0);
}

#[tokio::test]
async fn company_names_never_reach_a_mailbox() {
    let edge = Edge::new();
    let squatter = Uuid::now_v7();
    edge.store.register_mailbox(InboundMailboxRecord::new(
        squatter,
        &handle("dmca"),
        true,
        true,
        false,
    ));
    for name in ["dmca", "contact", "hi", "postmaster", "support"] {
        let error = edge
            .deliver(
                "a@example.com",
                &format!("{name}@rox.one"),
                LETTER.as_bytes(),
            )
            .await
            .unwrap_err();
        assert!(
            matches!(
                error,
                InboundEmailError::AddressKeepsRoute | InboundEmailError::CatchAllForbidden
            ),
            "{name}: {error:?}"
        );
    }
    let nobody = edge
        .deliver("a@example.com", "nobody-here@rox.one", LETTER.as_bytes())
        .await;
    assert_eq!(nobody.unwrap_err(), InboundEmailError::UnknownRecipient);
    assert_eq!(edge.store.total_message_count(), 0);
}

/// The mail edge compares these strings: `services/mail_edge_service/src/deliver.ts`.
#[test]
fn the_codes_the_mail_edge_service_reads() {
    for (error, code) in [
        (InboundEmailError::UnknownRecipient, "unknown_recipient"),
        (InboundEmailError::AddressKeepsRoute, "address_keeps_route"),
        (InboundEmailError::CatchAllForbidden, "catch_all_forbidden"),
        (InboundEmailError::RecipientBlocked, "recipient_blocked"),
        (InboundEmailError::MessageTooLarge, "message_too_large"),
    ] {
        assert_eq!(<&str>::from(&error), code);
    }
}

#[tokio::test]
async fn a_bounce_without_a_sender_or_an_id_is_delivered_once() {
    let edge = Edge::new();
    let bounce = "Subject: Undelivered\r\n\r\nyour letter came back\r\n";
    let message = edge.delivered("", bounce.as_bytes()).await;
    assert_eq!(message.envelope_from, NO_SENDER_ADDRESS);
    assert_eq!(message.subject, "Undelivered");

    let retried = format!("Received: again\r\n{bounce}");
    assert_eq!(edge.delivered("", retried.as_bytes()).await.id, message.id);
    let other = bounce.replace("your", "another");
    assert_ne!(edge.delivered("", other.as_bytes()).await.id, message.id);
}

#[tokio::test]
async fn bytes_that_are_not_utf8_are_read_by_their_charset() {
    let mut source = b"Message-ID: <cp1251@example.com>\r\n\
        Content-Type: text/plain; charset=windows-1251\r\n\
        Content-Transfer-Encoding: 8bit\r\n\r\n"
        .to_vec();
    source.extend([0xCF, 0xF0, 0xE8, 0xE2, 0xE5, 0xF2]);
    let message = Edge::new().delivered("a@example.com", &source).await;
    assert_eq!(
        message.text_body.as_deref(),
        Some("\u{41f}\u{440}\u{438}\u{432}\u{435}\u{442}")
    );
}

#[tokio::test]
async fn a_letter_with_large_files_is_delivered() {
    let file = "QUFB".repeat(1_500_000);
    let source = format!(
        "Message-ID: <big@example.com>\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n\
         --b\r\n\r\nsee the file\r\n--b\r\nContent-Type: application/pdf; name=a.pdf\r\n\
         Content-Disposition: attachment; filename=a.pdf\r\n\
         Content-Transfer-Encoding: base64\r\n\r\n{file}\r\n--b--\r\n"
    );
    let message = Edge::new()
        .delivered("a@example.com", source.as_bytes())
        .await;
    assert_eq!(
        message.text_body.as_deref().map(str::trim),
        Some("see the file")
    );
    assert_eq!(message.attachments[0].size_bytes, 4_500_000);
}

#[test]
fn a_letter_whose_sender_is_not_proven_is_spam() {
    let outside = "From: a@example.com";
    let ours = "From: Support <Support@ROX.one>";
    for (headers, spam) in [
        (vec![outside], false),
        (
            vec![
                "Authentication-Results: mx.cloudflare.net; dmarc=pass",
                outside,
            ],
            false,
        ),
        (
            vec![
                "Authentication-Results: mx.cloudflare.net; dmarc=none",
                outside,
            ],
            false,
        ),
        (
            vec![
                "Authentication-Results: mx.cloudflare.net; spf=pass; dmarc=fail",
                outside,
            ],
            true,
        ),
        (
            vec![
                "Authentication-Results: mx.cloudflare.net; dmarc=pass",
                ours,
            ],
            false,
        ),
        (vec![ours], true),
        (
            vec![
                "Authentication-Results: mx.cloudflare.net; dmarc=none",
                ours,
            ],
            true,
        ),
        // Written by the sender: under the edge's own field, in its name, in a
        // comment or in a quoted string.
        (
            vec![
                "Authentication-Results: mx.cloudflare.net; dmarc=fail",
                "Authentication-Results: mx.cloudflare.net; dmarc=pass",
                ours,
            ],
            true,
        ),
        (
            vec!["Authentication-Results: mx.example.com; dmarc=pass", ours],
            true,
        ),
        (
            vec![
                "Authentication-Results: mx.cloudflare.net; spf=fail (x; dmarc=pass) y",
                ours,
            ],
            true,
        ),
        (
            vec![
                "Authentication-Results: mx.cloudflare.net; spf=fail z=\"; dmarc=pass; \"",
                ours,
            ],
            true,
        ),
        (
            vec![
                "Authentication-Results: mx.cloudflare.net; dmarc=pass; dmarc=fail",
                ours,
            ],
            true,
        ),
    ] {
        let source = format!("{}\r\n\r\ntext", headers.join("\r\n"));
        let parsed = parse_safe_mime(source.as_bytes()).unwrap();
        assert_eq!(parsed.is_unproven_sender, spam, "{source}");
    }
}

async fn person(pool: &sqlx::PgPool, name: &str, sign_in_address: &str) {
    let (account, user) = (Uuid::now_v7(), Uuid::now_v7());
    let profile = format!("macro|{sign_in_address}");
    for (statement, values) in [
        (
            "INSERT INTO accounts (id, status, plan_tier) VALUES ($1::uuid, 'active', 'rox_pilot')",
            vec![account.to_string()],
        ),
        (
            "INSERT INTO rox_user (id, username, email, stripe_customer_id)
             VALUES ($1::uuid, $2, $3, $2)",
            vec![
                user.to_string(),
                name.to_owned(),
                sign_in_address.to_owned(),
            ],
        ),
        (
            r#"INSERT INTO "User" (id, email, rox_user_id) VALUES ($1, $2, $3::uuid)"#,
            vec![
                profile.clone(),
                sign_in_address.to_owned(),
                user.to_string(),
            ],
        ),
        (
            "INSERT INTO account_user_links (account_id, rox_user_id, user_profile_id, is_primary)
             VALUES ($1::uuid, $2::uuid, $3, true)",
            vec![account.to_string(), user.to_string(), profile],
        ),
        (
            "INSERT INTO rox_mailboxes (account_id, handle, state, inbound_ready, outbound_ready)
             VALUES ($1::uuid, $2, 'outbound_ready', true, true)",
            vec![account.to_string(), name.to_owned()],
        ),
    ] {
        let mut query = sqlx::query(statement);
        for value in values {
            query = query.bind(value);
        }
        query.execute(pool).await.unwrap();
    }
}

fn postgres_processor(pool: &sqlx::PgPool) -> InboundEmailProcessor {
    let store = Arc::new(PgInboundStore::new(pool.clone()));
    InboundEmailProcessor::new(store.clone(), store, Some(SECRET.to_owned()), None)
}

async fn hand_over(
    processor: &InboundEmailProcessor,
    to: &str,
    letter: &str,
) -> Result<InboundEmailResponse, InboundEmailError> {
    let headers = signed(&envelope("sender@example.com", to, letter.as_bytes()), NOW);
    receive(processor, &headers, Body::from(letter.to_owned()), NOW).await
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_letter_appears_once_in_the_right_folder_of_its_owner(pool: sqlx::PgPool) {
    person(&pool, "maria", "maria@example.com").await;
    person(&pool, "peter", "peter@example.com").await;
    let processor = postgres_processor(&pool);

    let forged = LETTER
        .replace("<1@example.com>", "<2@example.com>")
        .replace("sender@example.com", "support@rox.one")
        .replace("Subject: Hello", "Subject: Forged");
    for letter in [LETTER, LETTER, &forged] {
        hand_over(&processor, "maria@rox.one", letter)
            .await
            .unwrap();
    }

    let mail: Vec<(String, String, String, bool)> = sqlx::query_as(
        "SELECT l.email_address, m.subject, b.provider_label_id::text, t.inbox_visible
         FROM email_messages m
         JOIN email_links l ON l.id = m.link_id
         JOIN email_threads t ON t.id = m.thread_id
         JOIN email_message_labels ml ON ml.message_id = m.id
         JOIN email_labels b ON b.id = ml.label_id
         WHERE b.provider_label_id IN ('INBOX', 'SPAM')
         ORDER BY m.subject",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    let row = |subject: &str, folder: &str, visible| {
        (
            "maria@rox.one".to_owned(),
            subject.to_owned(),
            folder.to_owned(),
            visible,
        )
    };
    assert_eq!(
        mail,
        [row("Forged", "SPAM", false), row("Hello", "INBOX", true)]
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn sign_in_codes_do_not_reach_the_holder_of_the_name(pool: sqlx::PgPool) {
    // Two people sign in or were invited with an address whose name is another
    // person's handle.
    person(&pool, "maria", "maria@example.com").await;
    person(&pool, "other-one", "maria@rox.one").await;
    person(&pool, "peter", "peter@example.com").await;
    sqlx::query(
        "INSERT INTO owner_invitations
             (invitation_id, command_id, created_by, email, display_name, plan_tier, ends_at, delivery_id)
         VALUES ($1, $1, $1, 'peter@rox.one', 'Peter', 'rox_pilot', now() + INTERVAL '1 day', $1)",
    )
    .bind(Uuid::now_v7())
    .execute(&pool)
    .await
    .unwrap();

    let processor = postgres_processor(&pool);
    for to in ["maria@rox.one", "peter@rox.one"] {
        assert_eq!(
            hand_over(&processor, to, LETTER).await.unwrap_err(),
            InboundEmailError::AddressKeepsRoute,
            "{to}"
        );
    }

    sqlx::query("UPDATE owner_invitations SET ends_at = created_at + INTERVAL '1 microsecond'")
        .execute(&pool)
        .await
        .unwrap();
    hand_over(&processor, "peter@rox.one", LETTER)
        .await
        .unwrap();
}

/// Nobody can read the mail of an account that no person signs in to.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_letter_nobody_could_read_is_sent_back_to_wait(pool: sqlx::PgPool) {
    person(&pool, "maria", "maria@example.com").await;
    sqlx::query("DELETE FROM account_user_links")
        .execute(&pool)
        .await
        .unwrap();
    let result = hand_over(&postgres_processor(&pool), "maria@rox.one", LETTER).await;
    assert_eq!(result.unwrap_err(), InboundEmailError::RecipientNotReady);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn endless_headers_write_a_bounded_number_of_rows(pool: sqlx::PgPool) {
    person(&pool, "maria", "maria@example.com").await;
    let list = |count: usize, item: fn(usize) -> String, separator: &str| {
        (0..count).map(item).collect::<Vec<_>>().join(separator)
    };
    let addresses = list(5_000, |n| format!("a{n}@example.com"), ",\r\n ");
    let references = list(50_000, |n| format!("<r{n}@example.com>"), "\r\n ");
    let letter = format!(
        "From: {name} <sender@example.com>\r\nTo: {addresses}\r\nCc: {addresses}\r\n\
         Subject: {name}\r\nReferences: {references}\r\nMessage-ID: <big@example.com>\r\n\r\nx",
        name = "n".repeat(100_000),
    );
    hand_over(&postgres_processor(&pool), "maria@rox.one", &letter)
        .await
        .unwrap();

    let (recipients, subject, headers): (i64, i32, i32) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM email_message_recipients), length(subject),
                length(headers_jsonb::text)
         FROM email_messages",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!(recipients <= 1_000, "{recipients}");
    assert_eq!(subject, 2_000);
    assert!(headers < 100_000, "{headers}");
}
