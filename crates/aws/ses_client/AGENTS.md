# ses_client

Outbound email over Amazon SES or SMTP. `authentication_service` uses `Ses`:
SMTP when `SMTP_HOST` is set (Mailpit locally, a relay such as Resend with a
login), otherwise SES. A new kind of email builds its HTML and calls
`Ses::send_email`; don't add a transport branch per email kind.

`notification_service` has its own SES path and uses only `SmtpConfig::with_login`
and `SmtpConfig::send`, through `notification_outbound::email::EmailTransport`.

- `#[cfg(test)] pub use MockSesClient as Ses`: tests always get the mock, so
  the real `SesClient` can't be exercised under `cargo test`.
- Without a login, or with `SMTP_TLS=none`, SMTP is plaintext
  (`builder_dangerous`): only for a mail sink on the same machine or network.
- Errors from `SmtpConfig::send` leave out the recipient's address, which a
  server often repeats in its refusal. Keep it that way: they are logged.
