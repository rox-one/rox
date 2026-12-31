---
pr: 420
title: "fix(documents): let bots edit documents for the person they act for"
date: 2026-12-31
area: "documents"
crates:
  - "documents_core"
  - "entity_access_core"
paths:
  - "crates/documents/documents/core/src/models.rs"
  - "crates/documents/documents/core/src/service.rs"
  - "crates/documents/documents/core/src/service/tests.rs"
  - "crates/entities/access/entity_access/core/src/service/test.rs"
severity: user-facing
source: written
---

# fix(documents): let bots edit documents for the person they act for

[#420](https://github.com/rox-one/rox/pull/420).

## Symptom

A bot acting for a person was refused with "Unauthorized" when it renamed or
moved a document or changed its sharing, whatever access that person had. The
assistant's `RenameDocument` and `MoveToProject` tools act as such a bot, so they failed on
every document.

## Root cause

`edit_document` fills in the person for the share-link audit row on every
edit. It took them from `get_authenticated_user()`, which answers only for a
person's own sign-in and refuses every bot receipt. All permission checks had
passed by then. The line came with an upstream sync on 2026-12-11.

## Fix

The person now comes from `acting_user_id()`: the signed-in person, or the
one a bot acts for. Folders, projects and calls fill in the same audit row
this way. The published event still names the bot, with the person as
`on_behalf_of`. Receipts with no person behind them (a team's bot, internal
and signed-out callers) are refused as before.

## How it was found

Two failing tests in `documents_core`, seen while working on another change.
They had failed on `main` since the sync.

## Prevention

The two tests pass again. New ones cover the audited person and published bot,
a bot for an editor being refused sharing and moves, a bot being refused edits
of a document its person only views, and receipts with nobody behind them.

## Prior art

- [#99](https://github.com/rox-one/rox/pull/99) `2026-12-28-pr99-hold-account-managers-to-their-grant.md`:
  the document routes hold a delegated caller to their grant before the
  service runs, so that check does not depend on this line.
