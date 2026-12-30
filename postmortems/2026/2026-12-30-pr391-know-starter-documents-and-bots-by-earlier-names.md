---
pr: 391
title: "fix(documents): know starter documents and bots by their earlier names"
date: 2026-12-30
area: "documents"
crates:
  - "rox_db_client"
  - "entity_access_outbound"
  - "mention_utils"
  - "messages_core"
paths:
  - "crates/comms/mention_utils/src/parse.rs"
  - "crates/comms/mention_utils/src/serialize/test.rs"
  - "crates/comms/mention_utils/src/tests.rs"
  - "crates/comms/messages/core/src/service/guest_chat.rs"
  - "crates/comms/messages/core/src/service/test/guest_chat.rs"
  - "crates/entities/access/entity_access/outbound/src/pg_access_repo/queries/document_access/test.rs"
  - "crates/entities/access/entity_access/outbound/src/pg_access_repo/queries/thread_access/test.rs"
  - "crates/rox_db/rox_db_client/migrations/20261230112800_guessable_starter_ids_under_rox_names.sql"
  - "tooling/rox_rebrand/test_rebrand.py"
  - "tooling/rox_rebrand/visible_name.py"
severity: user-facing
source: written
---

# fix(documents): know starter documents and bots by their earlier names

[#391](https://github.com/rox-one/rox/pull/391).

## Symptom

1. The rule that a link share does not open older starter documents
   (`document_id_is_guessable`) missed those created under a later title.
2. A message that mentioned a first-party agent before the product was renamed
   still showed the agent's former name in notifications, in text given to
   agents, and in the chat of a call's guests.

## Root cause

1. The SQL function compares with a fixed list of titles, and that list held
   only the first ones. The titles were renamed, and once translated, before
   ids stopped depending on them. The access test already named one later title
   and failed.
2. An upstream merge moved `mention_utils` and took the upstream version of
   `bot_display_name`, so `bot_id::is_legacy_display_name` lost its only caller.
   The guest chat formatter wrote the stored name without asking the registry.

## Fix

- A migration replaces the function with one that knows every title found in the
  repository's history. Owners and people with an explicit grant keep access.
- `bot_display_name` shows the registry's name when the tag holds a former name
  of the same bot, and the guest chat formatter uses it for bots.
- The rename tool leaves the old task title alone, because ids were made from it.
- Two stale tests follow the code: the text of a bot mention, and the CRM switch
  whose guard trigger `20261118000001` removed on purpose.

## How it was found

A comparison of changes made before the upstream import with the current code.

## Prevention

The access test covers all ten titles, and the mention tests cover the former
name in both fields of a tag. When a value is an input of a stored id, a rename
has to add the new value to every list that recognizes the id.

## Prior art

[#687](https://github.com/macro-inc/macro-internal/pull/687) added the function
and moved new starter documents to random ids.
[#99](https://github.com/id-2/0-macro/pull/99) covers lists of old names that the
rename tool changed.
Commit `dbe1d4653f` first showed the current name for a bot's former name.
