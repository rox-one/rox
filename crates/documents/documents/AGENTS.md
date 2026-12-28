# documents

Document lifecycle/content storage, AI document tools and SDK routes, and
file-type services (Canvas, spreadsheets, presentations, Word, Illustrator,
Photoshop). Layers: [`core`](core/AGENTS.md), [`inbound`](inbound/AGENTS.md), [`outbound`](outbound/AGENTS.md), [`cli`](cli/AGENTS.md).

## Checks
- `just rust-test -p documents_core -p documents_inbound -p documents_outbound -p documents_cli --all-features` (a migrated local RoxDB, and Redis
  at `REDIS_URL` for editing-session tests).
- `just -f crates/documents/documents/justfile check`.

## Gotchas
- Artifacts have [their own creation](../artifacts/AGENTS.md).
- Set `DocumentUpdatedMetadata.is_task` from document context; keep old-event fallback.
- Every statement that writes `"contentState"` also writes `"contentFailure"`
  (NULL unless failed), or the DB check rejects it.
- Markdown write-backs take text and revision from one `/{id}/markdown` read
  and commit only at that revision (409 otherwise).
- Edit routes answer 502 when a worker edit may be partly applied; never spawn
  the AI-edit worker call: a disconnect must drop it.
- Word rooms use `docx_engine::collab` v3 + `opcAssets` (delegated through
  `word_core` and `office_runtime`); `/export`, `get_document_text`,
  `live_word_pdf`, `word_document`, `live-word-blocks` read/upgrade rooms
  through `office_runtime`. Copies of the current version copy a live room.
- `pg_released_attachments.rs` and `import_copies::trash_copy` mirror
  `soft_delete_document`; keep all three in step. New file-version writers take
  `save_document`'s row lock. Link attachments only via
  `link_live_document_email`, whose lock orders the link against the drain.
- Presentation edits go only through the live room (`ports::LivePresentationStore`,
  office_runtime's CAS loop); decks without a room are read from the v0 upload, never written.
- Record every stored upload once in `document_storage_usage`
  (`storage_usage::StorageUsageRepo`); triggers keep `storage_accounts.used_bytes`,
  never write it yourself. Earlier uploads: [recount](../../../docs/runbooks/storage-usage-recount.md).
- Wire `DocumentAudience` wherever sharing can change: `document.updated` names
  users who lost access.
- Scoped agent sessions can't change sharing (`refuse_sharing`); creating or
  moving a document into a folder calls `project_grants::refuse_filing(_in)` in
  the transaction that writes `projectId`.
- Imports keep source dates (`NewDocumentMetadata::builder(..).created_at(..).updated_at(..)`); folders widen to them.
- [Markdown backfill](cli/AGENTS.md): Just recipes per environment.
- Run the [orphaned email attachment scan](cli/AGENTS.md#orphaned-email-attachment-scan)
  in production once the released-attachment drain and trash expiry ship. Keep its property definition check outside the `OFFSET 0` fence.
- Realtime sync is `services/sync_service`; discussion comments are the
  `messages` toolset (only the mark-placing `CommentOnText` and `SuggestEdit` live here).
