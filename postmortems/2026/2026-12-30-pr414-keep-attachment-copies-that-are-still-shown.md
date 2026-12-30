---
pr: 414
title: "fix(data-cleanup): keep attachment copies that are still shown"
date: 2026-12-30
area: "data-cleanup"
crates:
  - "data_cleanup_service"
paths:
  - "services/data_cleanup_service/src/outbound.rs"
  - "services/data_cleanup_service/src/outbound/email_attachments.rs"
  - "services/data_cleanup_service/src/outbound/email_attachments/test.rs"
  - "services/data_cleanup_service/src/outbound/email_pictures.rs"
  - "services/data_cleanup_service/src/outbound/email_pictures/test.rs"
  - "services/data_cleanup_service/src/outbound/stored_file_uses.rs"
severity: internal
source: written
---

# fix(data-cleanup): keep attachment copies that are still shown

[#414](https://github.com/rox-one/rox/pull/414).

## Symptom

None seen. The `email-attachments` job would have queued a stored file for erasing
while another attachment, an email or a chat message still showed it.

## Root cause

The job took a mapping row without an attachment (`attachment_id IS NULL`) as proof
that nothing uses the file. The column only says that this row's attachment is gone.
The email workers that erase the file don't look for other uses either.

## Fix

- The job drops a file that another row with an attachment has, then runs the same
  search as `email-pictures` over emails, drafts, signatures, contacts, chat messages
  and profiles. That search moved to `outbound/stored_file_uses.rs`.
- Copies still in use are reported as `held`. When the time runs out before every email
  was searched, the job fails and queues nothing.
- Both jobs now also look at sound files attached to chat messages, which the search
  had left out.

## How it was found

Reading the code before the first erasing run, while explaining where rows without an
attachment come from.

## Prevention

`email_attachments/test.rs` covers a file another attachment has, a file an email shows,
and a run whose time is up. `services/data_cleanup_service/AGENTS.md` says where a new
column that can hold a stored file goes. The older `email_sfs_delete_service` Lambda
still queues every row without an attachment and is not changed here.

## Prior art

- [#295](https://github.com/rox-one/rox/pull/295): search every place that can show a
  stored picture before erasing it. That search is reused here.
- [#791](https://github.com/macro-inc/macro-internal/pull/791): a cleanup took a missing
  link row for an abandoned one, although a delete had removed it.
