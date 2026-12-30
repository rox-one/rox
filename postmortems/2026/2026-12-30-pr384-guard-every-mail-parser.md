---
pr: 384
title: "fix(email): check every mail source before it is parsed"
date: 2026-12-30
area: email
crates:
  - "email_api_client_outbound"
  - "email_service"
  - "email_types"
  - "email_utils"
  - "imap_engine_core"
  - "imap_engine_outbound"
paths:
  - "Cargo.lock"
  - "crates/email/email_api_client/outbound/Cargo.toml"
  - "crates/email/email_api_client/outbound/src/outlook/invitations.rs"
  - "crates/email/email_utils/AGENTS.md"
  - "crates/email/email_utils/src/mime.rs"
  - "crates/email/email_utils/src/mime/test.rs"
  - "crates/email/imap_engine/core/Cargo.toml"
  - "crates/email/imap_engine/core/src/bounce.rs"
  - "crates/email/imap_engine/core/src/bounce/test.rs"
  - "crates/email/imap_engine/core/src/service.rs"
  - "crates/email/imap_engine/core/src/service/folder_sync/arrivals.rs"
  - "crates/email/imap_engine/outbound/Cargo.toml"
  - "crates/email/imap_engine/outbound/src/protocol/sent.rs"
  - "crates/email/imap_engine/outbound/src/protocol/smtp.rs"
  - "crates/types/models/email_types/Cargo.toml"
  - "crates/types/models/email_types/src/sign_in_email.rs"
  - "services/email_service/src/outbound/email_api/imap/mime/test.rs"
  - "services/email_service/src/outbound/mime.rs"
severity: internal
source: written
---

# Check every mail source before it is parsed

[#384](https://github.com/rox-one/rox/pull/384)

## Symptom

The check of what a message costs to parse ran for some mail sources and not for
others. It also refused ordinary mail whose text has more than 10,000 lines that
begin with `--`, such as a database dump.

## Root cause

The check was a separate function that a caller had to remember before calling
`mailparse`. Code written before it, or in another crate, called the library
directly. The limit on lines counted everything that looked like a delimiter,
whether or not the message declared such a boundary.

## Fix

- `email_utils::mime::parse_mail` and `parse_headers` run the check and then the
  library. IMAP, archive import, calendar invitations, bounce classification,
  the sign-in mail check and outgoing mail use them.
- Only lines that begin with a boundary the message declares count towards the
  limit.

## How it was found

Listing the other callers of `mailparse` after #383. The refused dump was found
by an independent review of the first version.

## Prevention

- `crates/email/email_utils/AGENTS.md` names the two functions as the only way to
  parse mail.
- The test of the check now goes through them, and covers a database dump and
  boundaries that begin with one another.

## Prior art

- [#383](https://github.com/rox-one/rox/pull/383): moved the check into
  `email_utils` and extended it, for the callers that already had it.
- [#33](https://github.com/id-2/0-macro/pull/33): introduced the check for
  inbound mail only.
