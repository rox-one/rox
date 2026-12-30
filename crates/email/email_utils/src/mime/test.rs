use std::time::{Duration, Instant};

use mailparse::MailHeaderMap as _;

use super::mime_is_cheap_to_parse;

#[test]
fn only_a_message_built_to_be_slow_is_refused() {
    let word = "=?UTF-8?B?0J/RgNC40LLQtdGC?= ";
    let recipients = format!("To: {}\r\n\r\nHello", word.repeat(1000));
    let table = format!("Subject: Table\r\n\r\n{}", "a * b = c; ".repeat(100_000));
    let long_name = "Content-Disposition: attachment; \
        filename*0*=UTF-8''%D0%9F; filename*1*=%D1%80; filename*2=.txt\r\n\r\nHello";
    for mail in [recipients.as_str(), table.as_str(), long_name] {
        assert!(mime_is_cheap_to_parse(mail.as_bytes()), "{}", &mail[..40]);
        // What the check lets through is read at once.
        let started = Instant::now();
        let parsed = mailparse::parse_mail(mail.as_bytes()).unwrap();
        parsed.headers.get_first_value("To");
        parsed.get_content_disposition();
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    let nested: String = (0..99)
        .map(|n| format!("Content-Type: multipart/mixed; boundary=x{n}y\r\n\r\n--x{n}y\r\n"))
        .collect();
    let parameters: String = (0..20_000).map(|n| format!("a{n}*0*=;")).collect();
    let hidden = parameters
        .replace('*', "=2A")
        .replace('=', "=3D")
        .replace("=3D2A", "=2A");
    let copies: String = (1..60_000).map(|n| format!("a*{n}*=;")).collect();
    for mail in [
        format!("Subject: {}\r\n\r\n", "=?".repeat(500_000)),
        format!("Subject:=?{}\r\n\r\n", "?=a".repeat(500_000)),
        format!("Subject: x\n{}\r\n", "\t\n".repeat(1_000_001)),
        // Every multipart looks for its own boundary in all that follows.
        format!("{nested}{}", "-".repeat(5_000_000)),
        // Every end of a word is counted from the start of the line.
        format!("Subject: =?{}\r\n\r\n", "?=a".repeat(500_000)),
        format!(
            "Subject: {}{}\r\n\r\n",
            " =?".repeat(1_000),
            "?=a".repeat(1_000)
        ),
        // Offsets in bytes and in characters differ after the first letter.
        format!("Subject: =?é{}\r\n\r\n", "?= a".repeat(100_000)),
        format!(
            "Subject: {}{}\r\n\r\n",
            "x\x0b=?".repeat(20),
            "?=a".repeat(4_000)
        ),
        format!("Content-Type: text/plain; {parameters}\r\n\r\n"),
        format!("content-disposition: =?utf-8?Q?attachment;{hidden}?=\r\n\r\n"),
        format!(
            "Content-Type: text/plain; a*0*={};{copies}\r\n\r\n",
            "x".repeat(500_000)
        ),
        format!(
            "Content-Type: multipart/mixed;\r\n boundary={}x\r\n\r\n",
            "-".repeat(3_000_000)
        ),
    ] {
        assert!(!mime_is_cheap_to_parse(mail.as_bytes()), "{}", &mail[..40]);
    }
}
