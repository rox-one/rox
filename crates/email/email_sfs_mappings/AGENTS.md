# email_sfs_mappings

Where an image the email service rehosted to the static file service lives,
keyed by its source URL or key (`email_sfs_mappings`), so each source is
uploaded once. Layers: [`core`](core/AGENTS.md), [`outbound`](outbound/AGENTS.md).

## Gotchas

- A mapping keyed by a URL serves every inbox that sees that URL, so only
  public URLs are stored by URL (`sfs_map` drops private ones); a per-inbox
  source carries the inbox in its key, as Outlook avatars do.
- Write a row for every upload. One that no lookup may answer with (a private image, a lost
  race, a source over 2,000 bytes) is a copy, `copy/<destination>`: without a row nothing
  ever finds the file again.
- Never delete a file whose mapping lookups still answer with: an email that was handed it
  may not be stored yet. Retire the mapping first (`SfsMappingCleanup`).
- `data_cleanup email-pictures` erases what nothing uses
  ([runbook](../../../docs/runbooks/data-cleanup.md)).

## Checks

- `just rust-test -p email_sfs_mappings_outbound`
