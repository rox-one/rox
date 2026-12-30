---
pr: 395
title: "fix(email): read IMAP letters away from the threads that serve requests"
date: 2026-12-30
area: email
crates:
  - email_api_client_outbound
  - email_service
  - imap_engine_core
paths:
  - "crates/email/email_api_client/outbound/Cargo.toml"
  - "crates/email/email_api_client/outbound/src/outlook/invitations.rs"
  - "crates/email/imap_engine/core/Cargo.toml"
  - "crates/email/imap_engine/core/src/service.rs"
  - "crates/email/imap_engine/core/src/service/recent.rs"
  - "crates/email/imap_engine/core/src/service/test/reads.rs"
  - "services/email_service/src/outbound/email_api/imap.rs"
  - "services/email_service/src/outbound/email_api/imap/test.rs"
severity: internal
source: written
---

# fix(email): read IMAP letters away from the threads that serve requests

[#395](https://github.com/rox-one/rox/pull/395)

## Symptom

A whole letter from an IMAP mailbox was parsed on an async worker: when it was
synchronised, when the recent inbox was read, when an attachment was opened and
when the engine looked for a bounce. The MIME source of an Outlook invitation
was parsed there too. While a large letter was read, every request and consumer
waiting for that worker stood still. Not measured in use.

## Root cause

The shared, limited parser came after these call sites, and they were not moved
to it. Nothing in the checks finds a direct call.

## Fix

All five call sites hand the letter to `email_utils::off_async_workers`, which
parses on the blocking pool with one limit for the whole process. Results and
errors of a letter that parses, or does not, are as before.

A parser that panics is now a permanent failure of that letter: the mailbox queue
gives it up after 3 tries. In the recent inbox the engine leaves such a letter
out and returns the others.

## How it was found

Code review of the merged mail changes. The first version answered a transient
failure for a panic, as the Gmail reader does. Review found that the queue behind
IMAP never gives up a transient failure, so such a letter would have been fetched
every 30 minutes for good and its mailbox import never completed.

## Prevention

Tests take the only thread of the blocking pool and fail if a letter, an
attachment or the recent inbox is read without it. Two more fix what a stopped
parser answers. The Outlook call site and the single letter read of the gateway
have no such test.

Known limits: our own outgoing mail is still parsed on the worker before it is
sent. Mail import has its own limit beside the shared one.

## Prior art

- [#168](https://github.com/rox-one/rox/pull/168) and
  [#180](https://github.com/rox-one/rox/pull/180): moved the other mail readers
  to the shared parser and made a stopped parser retryable for queues that have
  a dead-letter queue.
- [#384](https://github.com/rox-one/rox/pull/384): the cost check in front of
  every mail parser, which stays inside the moved code.
