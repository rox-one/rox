//! SMTP delivery. Plaintext to a local sink (Mailpit) in local mode, or
//! authenticated TLS to a real provider (e.g. Resend on port 587) when
//! credentials and/or TLS are configured.

use std::fmt::{self, Formatter};
use std::time::Duration;

use anyhow::{Context, Result};
use lettre::message::header::{HeaderName, HeaderValue};
use lettre::message::{Mailbox, MultiPart};
use lettre::transport::smtp::authentication::Credentials;
use lettre::{Address, AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor};
use nom::Parser;
use nom::bytes::complete::{tag, take_until};
use nom::error::Error as NomError;
use nom::sequence::preceded;

/// Resend's name for the key that keeps a repeated email from going out twice.
const IDEMPOTENCY_HEADER: &str = "Resend-Idempotency-Key";

/// Longest wait for one mail to be handed over, connection and login included.
const SEND_TIMEOUT: Duration = Duration::from_secs(10);

/// How the SMTP connection is encrypted.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum SmtpTls {
    /// No TLS (a local mail sink only).
    Plaintext,
    /// Connect in plaintext, then upgrade with STARTTLS (e.g. Resend on 587).
    StartTls,
    /// TLS from the first byte (implicit TLS, usually port 465).
    Implicit,
}

/// SMTP transport settings: host/port plus optional credentials and TLS mode.
#[derive(Clone)]
pub struct SmtpConfig {
    host: String,
    port: u16,
    username: Option<String>,
    password: Option<String>,
    tls: SmtpTls,
}

impl SmtpConfig {
    /// Settings for a relay that needs a login. `None` unless the host, the
    /// username and the password are all there, so a host on its own never
    /// turns SMTP on. `tls` is an `SMTP_TLS` value; unset means STARTTLS.
    pub fn with_login(
        host: Option<&str>,
        port: u16,
        username: Option<&str>,
        password: Option<&str>,
        tls: Option<&str>,
    ) -> Option<Self> {
        let [host, username, password] =
            [host, username, password].map(|value| value.filter(|value| !value.is_empty()));
        Some(Self::new(
            host?.to_owned(),
            port,
            Some(username?.to_owned()),
            Some(password?.to_owned()),
            tls,
        ))
    }

    /// Build settings from the raw env values. Credentials require both a
    /// username and a password; unless `SMTP_TLS` says otherwise, their
    /// presence selects STARTTLS, while their absence keeps the plaintext
    /// Mailpit behavior.
    pub(crate) fn new(
        host: String,
        port: u16,
        username: Option<String>,
        password: Option<String>,
        tls: Option<&str>,
    ) -> Self {
        let username = username.filter(|value| !value.is_empty());
        let password = password.filter(|value| !value.is_empty());
        let (username, password) = match (username, password) {
            (Some(username), Some(password)) => (Some(username), Some(password)),
            (None, None) => (None, None),
            _ => {
                tracing::warn!(
                    "SMTP_USERNAME and SMTP_PASSWORD must both be set; ignoring partial SMTP credentials"
                );
                (None, None)
            }
        };

        let tls = match parse_tls(tls) {
            Some(tls) => tls,
            None => {
                if tls.is_some_and(|value| !value.trim().is_empty()) {
                    tracing::warn!(
                        "unrecognized SMTP_TLS value; using starttls when credentials are set, otherwise plaintext"
                    );
                }
                if username.is_some() {
                    SmtpTls::StartTls
                } else {
                    SmtpTls::Plaintext
                }
            }
        };

        if tls == SmtpTls::Plaintext && username.is_some() {
            tracing::warn!("SMTP_TLS=none sends the SMTP login unencrypted");
        }

        Self {
            host,
            port,
            username,
            password,
            tls,
        }
    }

    fn credentials(&self) -> Option<Credentials> {
        match (&self.username, &self.password) {
            (Some(username), Some(password)) => {
                Some(Credentials::new(username.clone(), password.clone()))
            }
            _ => None,
        }
    }

    /// Build the lettre transport without connecting. TLS modes pick the
    /// matching relay builder; `builder_dangerous` is reserved for plaintext.
    fn mailer(&self) -> Result<AsyncSmtpTransport<Tokio1Executor>> {
        let builder = match self.tls {
            SmtpTls::Implicit => AsyncSmtpTransport::<Tokio1Executor>::relay(self.host.as_str())
                .context("building implicit-TLS SMTP transport")?,
            SmtpTls::StartTls => {
                AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(self.host.as_str())
                    .context("building STARTTLS SMTP transport")?
            }
            SmtpTls::Plaintext => {
                AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(self.host.as_str())
            }
        };
        let builder = builder.port(self.port);
        let builder = match self.credentials() {
            Some(credentials) => builder.credentials(credentials),
            None => builder,
        };
        Ok(builder.build())
    }
}

impl fmt::Debug for SmtpConfig {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        f.debug_struct("SmtpConfig")
            .field("host", &self.host)
            .field("port", &self.port)
            .field("username", &self.username)
            .field("password", &self.password.as_ref().map(|_| "<redacted>"))
            .field("tls", &self.tls)
            .finish()
    }
}

fn parse_tls(value: Option<&str>) -> Option<SmtpTls> {
    match value.map(str::trim) {
        Some(value) if value.eq_ignore_ascii_case("starttls") => Some(SmtpTls::StartTls),
        Some(value)
            if value.eq_ignore_ascii_case("implicit") || value.eq_ignore_ascii_case("tls") =>
        {
            Some(SmtpTls::Implicit)
        }
        // Sends the login in the clear, so it is never a fallback.
        Some(value) if value.eq_ignore_ascii_case("none") => Some(SmtpTls::Plaintext),
        _ => None,
    }
}

/// One email for [`SmtpConfig::send`].
#[derive(Clone, Copy)]
pub struct SmtpEmail<'a> {
    /// The From address, bare or with a display name.
    pub from: &'a str,
    /// A display name for a bare `from` address.
    pub from_name: Option<&'a str>,
    /// The recipient's address.
    pub to: &'a str,
    /// Where replies go, when not to the From address.
    pub reply_to: Option<&'a str>,
    /// The subject line.
    pub subject: &'a str,
    /// The HTML body.
    pub html: &'a str,
    /// The plain-text body; made from `html` when absent.
    pub text: Option<&'a str>,
    /// The same for every try to send this email. Resend sends one email per key in 24
    /// hours; other relays ignore it.
    pub idempotency_key: Option<&'a str>,
}

impl SmtpConfig {
    /// Send one email. Errors never carry the recipient's address.
    pub fn send<'a>(
        &'a self,
        email: SmtpEmail<'a>,
    ) -> impl Future<Output = Result<()>> + Send + 'a {
        self.send_in_time(email)
    }

    async fn send_in_time(&self, email: SmtpEmail<'_>) -> Result<()> {
        let sending = async {
            self.mailer()?
                .send(message(email)?)
                .await
                .map_err(|error| anyhow::anyhow!(without_addresses(&error, email)))
                .context("sending via SMTP")
        };
        tokio::time::timeout(SEND_TIMEOUT, sending)
            .await
            .context("the SMTP server took too long")??;
        Ok(())
    }
}

/// The error and its causes. A server often repeats the address it refuses.
fn without_addresses(error: &lettre::transport::smtp::Error, email: SmtpEmail<'_>) -> String {
    let mut text = error.to_string();
    let mut cause = std::error::Error::source(error);
    while let Some(error) = cause {
        text.push_str(": ");
        text.push_str(&error.to_string());
        cause = error.source();
    }
    [Some(email.to), email.reply_to]
        .into_iter()
        .flatten()
        .fold(text, |text, address| {
            // Servers may answer with the address in another case. Lower-casing ASCII
            // keeps every byte offset.
            let lower = text.to_ascii_lowercase();
            let mut hidden = String::with_capacity(text.len());
            let mut rest = 0;
            for (start, found) in lower.match_indices(&address.to_ascii_lowercase()) {
                hidden.push_str(&text[rest..start]);
                hidden.push_str("<address>");
                rest = start + found.len();
            }
            hidden + &text[rest..]
        })
}

fn message(email: SmtpEmail<'_>) -> Result<Message> {
    let mut from = mailbox(email.from).context("parsing from address")?;
    if let Some(name) = email.from_name {
        from.name = Some(name.to_owned());
    }
    let mut builder = Message::builder()
        .from(from)
        .to(mailbox(email.to).context("parsing to address")?)
        .subject(email.subject);
    if let Some(reply_to) = email.reply_to {
        builder = builder.reply_to(mailbox(reply_to).context("parsing reply-to address")?);
    }
    if let Some(key) = email.idempotency_key {
        builder = builder.raw_header(HeaderValue::new(
            HeaderName::new_from_ascii_str(IDEMPOTENCY_HEADER),
            key.to_owned(),
        ));
    }
    let text = email
        .text
        .map_or_else(|| html_to_plain_text(email.html), str::to_owned);
    builder
        .multipart(MultiPart::alternative_plain_html(
            text,
            email.html.to_owned(),
        ))
        .context("building SMTP message")
}

/// Send a multipart plain+HTML email over SMTP using the configured auth/TLS mode.
pub(crate) async fn send_email_smtp(
    config: &SmtpConfig,
    from_email: &str,
    to_email: &str,
    subject: &str,
    content: &str,
) -> Result<()> {
    config
        .send(SmtpEmail {
            from: from_email,
            from_name: None,
            to: to_email,
            reply_to: None,
            subject,
            html: content,
            text: None,
            idempotency_key: None,
        })
        .await
}

fn mailbox(email: &str) -> Result<Mailbox> {
    if let Ok(parsed) = email.parse::<Mailbox>() {
        return Ok(parsed);
    }
    let address: Address = email.parse().context("invalid email address")?;
    Ok(Mailbox::new(None, address))
}

/// The text of `html` for readers that show no HTML. A web link keeps its
/// address after its text: for some of these mails the link is the point.
fn html_to_plain_text(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    // The open link's address and where its text starts in `out`.
    let mut link: Option<(String, usize)> = None;
    let mut tag_buf = String::new();
    let mut in_tag = false;
    let mut skip_depth: usize = 0;

    for ch in html.chars() {
        match ch {
            '<' => {
                in_tag = true;
                tag_buf.clear();
            }
            '>' if in_tag => {
                in_tag = false;
                let tag = tag_buf.trim().to_ascii_lowercase();
                let name = tag
                    .trim_start_matches('/')
                    .split(|c: char| c.is_whitespace() || c == '/')
                    .next()
                    .unwrap_or("");
                let is_closing = tag.starts_with('/');

                if matches!(name, "head" | "style" | "script") {
                    if is_closing {
                        skip_depth = skip_depth.saturating_sub(1);
                    } else if !tag.ends_with('/') {
                        skip_depth += 1;
                    }
                    continue;
                }

                if name == "a" && skip_depth == 0 {
                    if !is_closing {
                        link = web_address(&tag_buf).map(|address| (address, out.len()));
                    } else if let Some((address, start)) = link.take() {
                        // A link around a picture has no text and needs no address.
                        let text = out[start..].trim();
                        if !text.is_empty() && text != address {
                            out.truncate(out.trim_end().len());
                            out.push(' ');
                            out.push_str(&address);
                        }
                    }
                }

                if skip_depth == 0
                    && matches!(
                        name,
                        "p" | "div" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "tr" | "br" | "li"
                    )
                    && (is_closing || name == "br")
                    && !out.is_empty()
                    && !out.ends_with('\n')
                {
                    out.push('\n');
                }
            }
            c if in_tag => tag_buf.push(c),
            _ if skip_depth > 0 => {}
            c if c.is_whitespace() => {
                if !out.is_empty() && !out.ends_with([' ', '\n']) {
                    out.push(' ');
                }
            }
            c => out.push(c),
        }
    }

    let text = out
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join("\n");
    // Last, so a decoded `<` is never read as a tag.
    html_escape::decode_html_entities(&text).into_owned()
}

/// The `http(s)` address in an `<a …>` tag's text, still HTML-encoded.
fn web_address(link: &str) -> Option<String> {
    let href = (take_until(" href=\""), tag(" href=\""));
    let (_, address) = preceded(href, take_until::<_, _, NomError<&str>>("\""))
        .parse(link)
        .ok()?;
    (address.starts_with("https://") || address.starts_with("http://")).then(|| address.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(username: Option<&str>, password: Option<&str>, tls: Option<&str>) -> SmtpConfig {
        SmtpConfig::new(
            "smtp.example.com".to_string(),
            587,
            username.map(str::to_string),
            password.map(str::to_string),
            tls,
        )
    }

    #[test]
    fn credentials_default_to_starttls() {
        let config = config(Some("resend"), Some("api-key"), None);
        assert_eq!(config.tls, SmtpTls::StartTls);
        assert!(config.credentials().is_some());
    }

    #[test]
    fn no_credentials_keeps_plaintext() {
        let config = config(None, None, None);
        assert_eq!(config.tls, SmtpTls::Plaintext);
        assert!(config.credentials().is_none());
    }

    #[test]
    fn explicit_tls_modes_are_parsed() {
        assert_eq!(config(None, None, Some("starttls")).tls, SmtpTls::StartTls);
        assert_eq!(config(None, None, Some("implicit")).tls, SmtpTls::Implicit);
        assert_eq!(config(None, None, Some("TLS")).tls, SmtpTls::Implicit);
        assert_eq!(
            config(Some("a"), Some("b"), Some("none")).tls,
            SmtpTls::Plaintext
        );
    }

    #[test]
    fn a_login_relay_needs_the_host_and_both_halves_of_the_login() {
        let relay =
            |host, username, password| SmtpConfig::with_login(host, 587, username, password, None);
        let (host, user, key) = (Some("smtp.example.com"), Some("resend"), Some("api-key"));
        for (host, username, password) in [
            (None, user, key),
            (host, None, None),
            (host, user, None),
            (host, None, key),
            (host, user, Some("")),
            (host, Some(""), key),
            (Some(""), user, key),
        ] {
            assert!(relay(host, username, password).is_none());
        }
        let config = relay(host, user, key).expect("complete settings");
        assert_eq!(config.tls, SmtpTls::StartTls);
        assert!(config.credentials().is_some());
    }

    fn email<'a>() -> SmtpEmail<'a> {
        SmtpEmail {
            from: "no-reply@rox.one",
            from_name: None,
            to: "bob@example.com",
            reply_to: None,
            subject: "Subject",
            html: "<p>From the HTML</p>",
            text: None,
            idempotency_key: None,
        }
    }

    fn formatted(email: SmtpEmail<'_>) -> String {
        String::from_utf8(message(email).expect("message").formatted()).expect("UTF-8")
    }

    #[test]
    fn a_message_carries_the_sender_name_reply_address_and_text_part() {
        let mail = formatted(SmtpEmail {
            from_name: Some("Alice Example (via Rox)"),
            reply_to: Some("alice@example.com"),
            text: Some("Written text"),
            ..email()
        });
        // "Alice Example (via Rox)", encoded because of the parentheses.
        assert!(
            mail.contains("From: =?utf-8?b?QWxpY2UgRXhhbXBsZSAodmlhIFJveCk=?= <no-reply@rox.one>")
        );
        assert!(mail.contains("Reply-To: alice@example.com"));
        assert!(mail.contains("Written text"));
        assert!(mail.contains("<p>From the HTML</p>"));
    }

    #[test]
    fn a_message_without_a_text_part_gets_one_from_its_html() {
        let mail = formatted(email());
        assert!(!mail.contains("Reply-To"));
        assert_eq!(mail.matches("From the HTML").count(), 2);
    }

    #[test]
    fn a_sender_name_cannot_add_headers() {
        let mail = formatted(SmtpEmail {
            from_name: Some("Eve\r\nBcc: victim@example.com"),
            subject: "Hi\r\nBcc: victim@example.com",
            ..email()
        });
        assert!(!mail.contains("\nBcc:"));
    }

    #[test]
    fn partial_credentials_are_ignored() {
        for (username, password) in [(Some("resend"), None), (None, Some("api-key"))] {
            let config = config(username, password, None);
            assert_eq!(config.tls, SmtpTls::Plaintext);
            assert!(config.credentials().is_none());
        }
    }

    #[test]
    fn unrecognized_tls_falls_back_safely() {
        assert_eq!(
            config(Some("resend"), Some("api-key"), Some("bogus")).tls,
            SmtpTls::StartTls
        );
        assert_eq!(config(None, None, Some("bogus")).tls, SmtpTls::Plaintext);
    }

    #[test]
    fn mailers_build_for_every_mode() {
        for config in [
            config(None, None, None),
            config(Some("resend"), Some("api-key"), None),
            config(Some("resend"), Some("api-key"), Some("implicit")),
        ] {
            assert!(config.mailer().is_ok());
        }
    }

    #[test]
    fn debug_does_not_leak_the_password() {
        let config = config(Some("resend"), Some("super-secret-key"), None);
        let debug = format!("{config:?}");
        assert!(!debug.contains("super-secret-key"));
        assert!(debug.contains("<redacted>"));
    }

    #[test]
    fn mailbox_parses_display_name_and_bare_address() {
        let named = mailbox("Rox <welcome@rox.one>").expect("named mailbox");
        assert_eq!(named.name.as_deref(), Some("Rox"));
        assert_eq!(named.email.to_string(), "welcome@rox.one");

        let bare = mailbox("no-reply@rox.one").expect("bare mailbox");
        assert_eq!(bare.name, None);
        assert_eq!(bare.email.to_string(), "no-reply@rox.one");
    }

    #[test]
    fn html_to_plain_text_strips_tags_and_skips_head_cleanly() {
        let plain = html_to_plain_text(
            "<html><head><title>Hidden</title><style>.x{color:red}</style></head><body><p>Ваш код:</p><div><span>919513</span></div></body></html>",
        );
        assert_eq!(plain, "Ваш код:\n919513");
    }

    #[test]
    fn plain_text_keeps_the_address_of_every_web_link() {
        let plain = html_to_plain_text(
            r##"<p>Confirm it: <a class="b" href="https://app.example.com/link?a=1&amp;b=2"> <b>Confirm</b> </a></p><p><a href="https://example.com/x">https://example.com/x</a> or <a href="mailto:a@example.com">a@example.com</a>, <a href="#top">top</a></p>"##,
        );
        assert_eq!(
            plain,
            "Confirm it: Confirm https://app.example.com/link?a=1&b=2\nhttps://example.com/x or a@example.com, top"
        );
    }

    #[test]
    fn plain_text_leaves_out_the_address_of_a_picture_link() {
        let plain = html_to_plain_text(
            r#"<div>Open this link.</div><a href="https://example.com"><img src="logo.png"></a><p>Hi</p>"#,
        );
        assert_eq!(plain, "Open this link.\nHi");
    }

    #[test]
    fn plain_text_decodes_html_codes_once_and_after_the_tags() {
        let plain = html_to_plain_text("<p>Tom &amp; &quot;Ann&quot; &lt;b&gt; &amp;lt;</p>");
        assert_eq!(plain, r#"Tom & "Ann" <b> &lt;"#);
    }
}
