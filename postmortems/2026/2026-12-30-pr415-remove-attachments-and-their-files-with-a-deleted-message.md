---
pr: 415
title: "fix(messages): remove attachments and their files with a deleted message"
date: 2026-12-30
area: "messages"
crates:
  - "messages_outbound"
  - "data_cleanup_service"
  - "sync_service_client"
paths:
  - "crates/comms/messages/outbound/src/pg_message_repo.rs"
  - "crates/comms/messages/outbound/src/pg_message_repo/removed_files.rs"
  - "crates/rox_db/rox_db_client/migrations/20261230233506_comms_removed_files.sql"
  - "services/data_cleanup_service/src/outbound/message_files.rs"
  - "services/data_cleanup_service/src/outbound/message_files/document_uses.rs"
  - "services/data_cleanup_service/src/outbound/message_files/table_uses.rs"
  - "crates/clients/services/sync_service_client/src/get_raw.rs"
severity: internal
source: written
---

# fix(messages): remove attachments and their files with a deleted message

[#415](https://github.com/rox-one/rox/pull/415).

## Symptom

A deleted message looked empty, but its attachment rows and uploaded files stayed in
storage for good. Editing an attachment away dropped the row and kept the file.

## Root cause

Deletion blanks the text and sets `deleted_at`. Reads return no attachments for a deleted
message, so nothing showed that the rows were still there. The static file service doesn't
know what uses a file, and no one owned erasing it.

## Fix

- Deleting a message or a thread, and an edit, delete the attachment rows and record the
  uploaded files in `comms_removed_files`, in the same transaction.
- The `message-files` job of `data_cleanup` looks at a file a day later. It erases a file
  that its sender uploaded and that no table and no document names, and nothing when a
  search could not finish.

## How it was found

Reading the code while preparing the clean-up of deleted data.

## Prevention

`pg_message_repo/test/removed_files.rs` covers each way an attachment leaves a message.
`message_files/test.rs` adds a table the job has never heard of and expects its file kept:
the columns searched come from the database's catalog, so no list can fall behind.

A test also caught the first version of `find_raw` taking a redirect for an empty document,
because `error_for_status` lets 3xx answers through. Only a 200 counts as content now.

## Prior art

- [#414](https://github.com/rox-one/rox/pull/414): a missing row is no proof that nothing
  uses the file; search for other uses first.
- [#295](https://github.com/rox-one/rox/pull/295): the same search for pictures of emails,
  over a list of columns kept by hand.
