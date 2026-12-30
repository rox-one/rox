# data_cleanup

Program that counts, and with `--execute` erases, data whose retention time is over, once,
and exits. A self-hosted server runs it on a timer; hosted environments use the scheduled
Lambdas instead (`services/deleted_item_poller_service` and the others in the
[runbook](../../docs/runbooks/data-cleanup.md)).

## Scope

- Owns: the command line, the per-run limit, the preview, and the queries that count.
- Not here: what erasing an item removes. Chats use
  `ai_chat_outbound::purge`, documents the storage service's delete worker, CRM
  removals `crm_outbound::crm_trash`, notifications `notification_core::retention`. Change
  it there, so both ways of running it stay the same.

## Checks

- `just rust-test -p data_cleanup` (needs a local RoxDB); after query changes,
  `nix develop --command just prepare_db` from the repository root.

## Gotchas

- A preview's sessions are read-only in Postgres (`outbound/session.rs`), so a job's `due`
  must not write.
- Logs go to stderr without `rox_entrypoint`, which writes to stdout; no trace is exported.
  Nothing hashes emails in these logs, so an error must not quote a user id.
- Reports list ids and dates only. Never add names, emails, or content.
- An item is checked again under a row lock right before it is erased: it may have been
  restored since it was listed. Queued documents carry `trashed_before` for the same check
  in the delete worker.
- Deleting a project deletes its child projects by foreign key, so `outbound/projects.rs`
  erases leaves only and holds a project with an unexpired descendant.
- A new column that can hold a static file's URL or id goes into
  `outbound/stored_file_uses.rs`, or `email-pictures` and `email-attachments` erase
  files it uses. `message-files` reads the columns from the catalog instead; a table that
  only records stored bytes goes into `NOT_USES` in `outbound/message_files/table_uses.rs`,
  or it holds every file.
