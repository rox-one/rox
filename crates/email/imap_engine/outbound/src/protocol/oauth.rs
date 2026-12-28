//! Explicit, ephemeral server-side OAuth authentication for known mail hosts.
use imap_engine_core::models::{Endpoint, Error, Secret, TlsMode};
use zeroize::Zeroizing;

/// Borrowed credentials from the host, never a request/serialized model.
#[derive(Clone, Copy)]
pub(super) enum Auth<'a> {
    Password(&'a Secret),
    Xoauth2(&'a Secret),
}

impl Auth<'_> {
    /// Keep a future internal caller from reusing a provider's bearer token
    /// on a discovered or user-supplied server. Password behavior is unchanged.
    pub(super) fn validate_endpoint(self, endpoint: &Endpoint, imap: bool) -> Result<(), Error> {
        if let Auth::Xoauth2(token) = self {
            let (host, port) = if imap {
                ("imap.yandex.com", 993)
            } else {
                ("smtp.yandex.com", 465)
            };
            if endpoint.host != host || endpoint.port != port || endpoint.tls != TlsMode::Implicit {
                return Err(Error::Forbidden);
            }
            drop(payload(&endpoint.username, token)?);
        }
        Ok(())
    }
}

/// The async-imap log facade is globally restricted by the email host. Do
/// not send bearer tokens if a caller raises that global logging ceiling.
pub(super) fn protocol_logging_safe(level: log::LevelFilter) -> bool {
    level <= log::LevelFilter::Warn
}

/// Permit only SASL values without delimiters, newlines or embedded controls.
pub(super) fn payload(username: &str, token: &Secret) -> Result<Zeroizing<Vec<u8>>, Error> {
    if !super::wire::address(username)
        || username
            .chars()
            .any(|c| c.is_control() || c.is_whitespace())
        || token.0.is_empty()
        || token.0.len() > 4096
        || !token.0.bytes().all(|b| b.is_ascii_graphic())
    {
        return Err(Error::Invalid);
    }
    let mut buffer = Zeroizing::new(Vec::new());
    buffer.extend_from_slice(b"user=");
    buffer.extend_from_slice(username.as_bytes());
    buffer.extend_from_slice(b"\x01auth=Bearer ");
    buffer.extend_from_slice(token.0.as_bytes());
    buffer.extend_from_slice(b"\x01\x01");
    Ok(buffer)
}

/// Endpoints are provider-owned rather than supplied by the caller or discovery.
/// A custom-domain Yandex mailbox is also supported after identity verification.
pub(super) fn yandex_endpoints(
    verified_email: &str,
    token: &Secret,
) -> Result<(Endpoint, Endpoint), Error> {
    drop(payload(verified_email, token)?);
    let endpoint = |host: &str, port| Endpoint {
        host: host.into(),
        port,
        tls: TlsMode::Implicit,
        username: verified_email.into(),
    };
    Ok((
        endpoint("imap.yandex.com", 993),
        endpoint("smtp.yandex.com", 465),
    ))
}

/// One SASL response is emitted for the initial empty continuation; any later
/// challenge gets an empty response. The access token is never resent.
pub(super) struct Xoauth2 {
    initial: Option<Zeroizing<Vec<u8>>>,
}

/// Do not implement Debug or Serialize for the transient SASL payload.
pub(super) struct SaslResponse(Zeroizing<Vec<u8>>);
impl AsRef<[u8]> for SaslResponse {
    fn as_ref(&self) -> &[u8] {
        self.0.as_slice()
    }
}
impl Xoauth2 {
    pub(super) fn new(username: &str, token: &Secret) -> Result<Self, Error> {
        Ok(Self {
            initial: Some(payload(username, token)?),
        })
    }
}
impl async_imap::Authenticator for Xoauth2 {
    type Response = SaslResponse;
    fn process(&mut self, challenge: &[u8]) -> Self::Response {
        let initial = self.initial.take();
        if challenge.is_empty() {
            if let Some(payload) = initial {
                return SaslResponse(payload);
            }
        }
        SaslResponse(Zeroizing::new(Vec::new()))
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use async_imap::Authenticator;
    use base64::{Engine, engine::general_purpose::STANDARD};
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

    #[test]
    fn raw_protocol_logging_disallows_bearer_authentication() {
        assert!(protocol_logging_safe(log::LevelFilter::Off));
        assert!(protocol_logging_safe(log::LevelFilter::Warn));
        assert!(!protocol_logging_safe(log::LevelFilter::Info));
        assert!(!protocol_logging_safe(log::LevelFilter::Debug));
        assert!(!protocol_logging_safe(log::LevelFilter::Trace));
    }

    #[test]
    fn sasl_payload_is_one_shot_and_rejects_control_injection() {
        let token = Secret("synthetic-oauth-token".into());
        assert_eq!(format!("{token:?}"), "[REDACTED]");
        let mut auth = Xoauth2::new("person@example.com", &token).unwrap();
        assert_eq!(
            auth.process(b"").as_ref(),
            b"user=person@example.com\x01auth=Bearer synthetic-oauth-token\x01\x01"
        );
        assert!(auth.process(b"error").as_ref().is_empty());
        assert!(auth.process(b"").as_ref().is_empty());
        let mut auth = Xoauth2::new("person@example.com", &token).unwrap();
        assert!(
            auth.process(b"unexpected first challenge")
                .as_ref()
                .is_empty()
        );
        assert!(auth.process(b"").as_ref().is_empty());
        assert!(payload("person@example.com\x01auth=other", &token).is_err());
        assert!(payload("person@example.com", &Secret("bad\r\n".into())).is_err());
        assert!(payload("person@example.com", &Secret("".into())).is_err());
    }

    #[test]
    fn oauth_hosts_are_fixed_even_for_a_custom_domain() {
        let (imap, smtp) =
            yandex_endpoints("mailbox@custom.example", &Secret("synthetic-token".into())).unwrap();
        assert_eq!(
            (imap.host.as_str(), imap.port, imap.tls),
            ("imap.yandex.com", 993, TlsMode::Implicit)
        );
        assert_eq!(
            (smtp.host.as_str(), smtp.port, smtp.tls),
            ("smtp.yandex.com", 465, TlsMode::Implicit)
        );
        assert_eq!(imap.username, "mailbox@custom.example");
        let token = Secret("synthetic-token".into());
        let auth = Auth::Xoauth2(&token);
        assert!(auth.validate_endpoint(&imap, true).is_ok());
        assert!(auth.validate_endpoint(&smtp, false).is_ok());
        let unsafe_host = Endpoint {
            host: "evil.example".into(),
            ..imap.clone()
        };
        assert_eq!(
            auth.validate_endpoint(&unsafe_host, true),
            Err(Error::Forbidden)
        );
        assert_eq!(auth.validate_endpoint(&smtp, true), Err(Error::Forbidden));
        assert!(
            Auth::Password(&token)
                .validate_endpoint(&unsafe_host, true)
                .is_ok()
        );
    }
    #[tokio::test]
    async fn imap_protocol_uses_xoauth2_and_does_not_repeat_token_on_error() {
        let token = Secret("synthetic-oauth-token".into());
        let (client, server) = tokio::io::duplex(4096);
        let peer = tokio::spawn(async move {
            let mut server = BufReader::new(server);
            let mut line = String::new();
            server.read_line(&mut line).await.unwrap();
            let tag = line.split_ascii_whitespace().next().unwrap().to_owned();
            assert!(line.ends_with(" AUTHENTICATE XOAUTH2\r\n"));
            server.get_mut().write_all(b"+ \r\n").await.unwrap();
            line.clear();
            server.read_line(&mut line).await.unwrap();
            let bytes = STANDARD.decode(line.trim_end()).unwrap();
            assert_eq!(
                bytes,
                b"user=person@example.com\x01auth=Bearer synthetic-oauth-token\x01\x01"
            );
            server.get_mut().write_all(b"+ ZXJyb3I=\r\n").await.unwrap();
            line.clear();
            server.read_line(&mut line).await.unwrap();
            assert_eq!(line, "\r\n");
            server
                .get_mut()
                .write_all(format!("{tag} NO [AUTHENTICATIONFAILED] rejected\r\n").as_bytes())
                .await
                .unwrap();
        });
        let result = async_imap::Client::new(client)
            .authenticate(
                "XOAUTH2",
                Xoauth2::new("person@example.com", &token).unwrap(),
            )
            .await;
        let error = result.err().expect("synthetic rejection").0;
        let safe = super::super::wire::imap_error(error, true);
        assert_eq!(safe, Error::CredentialsRejected);
        assert!(!safe.to_string().contains("synthetic-oauth-token"));
        peer.await.unwrap();
    }
}
