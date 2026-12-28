---
pr: 252
title: "fix(extensions): create a storage record at revision zero"
date: 2026-12-28
area: extensions
crates:
  - document_storage_service
paths:
  - "services/document_storage_service/src/extensions_runtime.rs"
  - "services/document_storage_service/src/extensions_runtime/test.rs"
  - "packages/extension-sdk/src/index.ts"
  - "apps/web/src/extensions/rox.open-design/chat.tsx"
  - "apps/web/src/extensions/rox.open-design/chat.test.tsx"
severity: user-facing
source: written
---

# Create a storage record at revision zero

[#252](https://github.com/rox-one/rox/pull/252)

## Symptom

- Adding a project memory record and creating the first specialist failed every
  time with a message about a concurrent write. Proposing a change to a shared
  note makes the same kind of write and would have failed too, but nothing in
  the product creates a shared note yet.
- When the upload of an Open Design deck failed once, or its tab closed in
  between, the deck's chat card waited 30 seconds and failed at every later
  showing.

Both were found by reading the code and reproduced in tests. Reports from people
were not looked for.

## Root cause

Packages write a new record with `ifRevision: 0`. The SDK's test host counts an
absent key as revision 0 and accepts that. The server ran
`UPDATE … WHERE revision = 0`, which never matches, because stored revisions
start at 1, and answered 409. The package tests use a test host, so none of them
met the server's rule.

The deck card stored a claim before it created the document. It gave the claim
back in no case, and nothing read the claim's `claimedAt`.

## Fix

- `ifRevision: 0` inserts the record and refuses when the key holds a value. The
  SDK documents the rule.
- The deck card claims its key with a conditional write, so a late claim no
  longer overwrites a finished deck. A failed card expires its claim at once,
  and a claim older than five minutes can be taken over.

A second deck is still possible when the tab closes, or the connection stays
away, between the upload and the record of it, and when an upload takes longer
than the five minutes.

The card needs the new server: with the old one it reports that the deck was not
created. `document_storage_service` goes out before the web app.

## How it was found

Code review of the merged extension pull requests.

## Prevention

A server test covers creation, a second creation, and a conditional write to an
absent key. Card tests cover the retry after a failure, the takeover of an old
claim, a lost write and the wait for a fresh claim. The server, retry and
takeover tests fail on the old code.

## Prior art

- [id-2/0-macro#288](https://github.com/id-2/0-macro/pull/288): work a stopped
  server had claimed is taken back once its claim expires.
- `save_activity_board_state` in `extensions_events_scheduler.rs` already
  creates its first record with `ON CONFLICT … DO NOTHING`.
