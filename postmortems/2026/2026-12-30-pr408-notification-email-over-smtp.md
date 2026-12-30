---
pr: 408
title: "fix(notifications): deliver digests and invitations over SMTP"
date: 2026-12-30
area: notifications
crates:
  - "ses_client"
  - "notification_core"
  - "notification_outbound"
  - "invite_email"
  - "email_formatting"
paths:
  - "services/notification_service/src/outgoing_mail.rs"
  - "crates/notifications/notification/core/src/service/egress.rs"
  - "crates/aws/ses_client/src/send_email_smtp.rs"
severity: user-facing
source: written
---

# Deliver digests and invitations over SMTP

[#408](https://github.com/rox-one/rox/pull/408)

## Symptom

- On a self-hosted stack no digest or invitation reached anyone, while sign-in
  codes arrived.
- The log repeated `Email delivery failed` for the same letters without end.
- The logo was broken in every letter, and invitation links led to localhost.

## Root cause

- `notification_service` built an SES client by hand and never read `SMTP_*`.
  `authentication_service` uses `ses_client::Ses::from_env`, which does. The
  stack runs LocalStack, which answers SES sends with 501.
- A failed letter was left to the queue's visibility timeout, with no last try.
- `invite_email` matched on the environment for its link host and ignored
  `OVERRIDE_APP_SERVICE_URL`. The logo's host serves nothing.

## Fix

- SMTP is used when host, user name and password are all set, else SES. Half a
  login fails startup.
- Seven tries over about 20 hours, then the letter is dropped, as is one older
  than a day. Failed tries give their rate-limit tickets back.
- One key per queued letter lets the relay refuse a repeat.
- Links into the app and the logo come from `AppServiceUrl`.

## How it was found

Comparing the live queue's stuck letters with the two services' senders.

## Prevention

- Tests cover the choice of transport, the retry steps, the age limit, returned
  tickets, and letter links and logo.
- The service logs at startup which transport it uses.
- `docs/guides/production-rox-one.md` lists the settings for all four services.

## Prior art

- [#207](https://github.com/rox-one/rox/pull/207): the same SMTP path dropped
  link addresses from the plain text part.
