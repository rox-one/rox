---
pr: 401
title: "fix(email): read outgoing mail headers away from the threads that serve requests"
date: 2026-12-30
area: email
crates:
  - "imap_engine_outbound"
  - "email_utils"
paths:
  - "crates/email/email_utils/src/off_async_workers.rs"
  - "crates/email/imap_engine/outbound/Cargo.toml"
  - "crates/email/imap_engine/outbound/src/protocol/smtp.rs"
severity: internal
source: written
---

# fix(email): read outgoing mail headers away from the threads that serve requests

[#401](https://github.com/rox-one/rox/pull/401)

## Symptom

Before a message is handed to a mailbox's SMTP server, its headers and those of
every attachment are read to decide whether the server must support
international addresses. That ran on an async worker, so with a large message
everything else on that worker waited. Not measured in use.

## Root cause

[#395](https://github.com/rox-one/rox/pull/395) moved the reading of received
letters to the shared, limited parser and left our own outgoing mail out.

## Fix

The read goes through `email_utils::off_async_workers`, under the deadline the
send already had. Nothing has been sent at that point, so running late answers
that sending is unavailable, which is a definite non-submission, and a parser
that stops refuses the message.

The helper now hands its tracing span back to the caller to close. Closed on the
blocking thread, it kept the caller's spans open wherever the subscriber is set
for one thread only, as in the tests.

## How it was found

Listed as left over by #395. The span problem was found by three existing
telemetry tests, which failed on the first version.

## Prevention

The existing SMTP tests cover the outcomes and the telemetry. No test holds the
blocking pool to prove the move, and no check finds a direct call to the parser.

## Prior art

- [#395](https://github.com/rox-one/rox/pull/395): the same move for received
  letters.
