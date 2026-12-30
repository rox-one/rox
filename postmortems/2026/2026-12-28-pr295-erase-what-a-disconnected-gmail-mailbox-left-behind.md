---
pr: 295
title: "fix(email): erase what a disconnected Gmail mailbox left behind"
date: 2026-12-28
area: "email"
crates:
  - "authentication_service"
  - "email_core"
  - "email_outbound"
  - "email_sfs_mappings_core"
  - "email_sfs_mappings_outbound"
  - "data_cleanup"
  - "email_service"
paths:
  - "services/authentication_service/src/outbound/google_identity_links.rs"
  - "services/authentication_service/src/api/webhooks/user/delete_user_webhook.rs"
  - "crates/email/email/core/src/mailbox/link_manager/purge.rs"
  - "crates/email/email/outbound/src/mailbox_pg/purge.rs"
  - "crates/email/email_sfs_mappings/outbound/src/cleanup.rs"
  - "services/data_cleanup_service/src/outbound/email_pictures.rs"
  - "services/email_service/src/util/process_pre_insert/sfs_map.rs"
severity: user-facing
source: written
---

# fix(email): erase what a disconnected Gmail mailbox left behind

[#295](https://github.com/rox-one/rox/pull/295).

## Symptom

Disconnecting a Gmail mailbox left three kinds of remnants behind: the Google
OAuth grant remained active on Google's side, notifications referencing threads
of the disconnected mailbox remained until normal retention expiry, and stored
email pictures and contact photos were not reclaimed once no mailbox or message
referenced them.

## Root cause

Unlinking a Google identity link removed the stored token without calling
Google's OAuth revoke endpoint. Mailbox purge deleted thread records without
deleting notifications tied to those threads. Picture uploads from private
signature images, lost races, and sources over 2,000 bytes skipped writing an
`email_sfs_mappings` row, and no cleanup job scanned unreferenced stored
pictures across emails, contacts, signatures, drafts, chat messages, and
profiles.

## Fix

- Revoke the Google OAuth grant with bounded retries before unlinking a Gmail
  mailbox without blocking disconnect on provider failures.
- Delete notifications for each purged thread batch inside the same transaction
  via the owning crate.
- Record all stored picture uploads in `email_sfs_mappings` and add the
  two-phase `data_cleanup email-pictures` job to retire and erase unreferenced
  files after a one-day hold.

## How it was found

Audit of disconnected mailbox erasure paths and data-cleanup coverage.

## Prevention

Unit and database tests cover OAuth revocation (`rpc/account_links/test.rs`),
transactional notification purge (`mailbox_pg/purge/test.rs`), SFS mapping
recording, and two-phase picture cleanup (`email_pictures/test.rs`).

## Prior art

None found.
