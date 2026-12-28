---
pr: 212
title: "fix(extensions): show one, current cost report of a session"
date: 2026-12-28
area: extensions
crates:
  - "agent_harness_service"
  - "document_storage_service"
  - "rox_db_client"
paths:
  - "services/agent_harness_service/src/anthropic_gateway.rs"
  - "services/document_storage_service/src/extensions_runtime.rs"
  - "services/document_storage_service/src/extensions_events_scheduler.rs"
  - "services/document_storage_service/src/extensions_dispatcher.rs"
  - "crates/rox_db/rox_db_client/migrations/20261228113025_ai_usage_unlinked_entity_idx_concurrently.sql"
  - "apps/web/src/extensions/rox.work-cost/views.tsx"
severity: user-facing
source: written
---

# Show one, current cost report of a session

[#212](https://github.com/rox-one/rox/pull/212)

## Symptom

- After an agent asked for the cost of a session, its header lost the child
  sessions and the budget until the next turn ended.
- A person looking at a session of someone else kept the first cost they saw,
  however long the session went on.
- Models with a discount were shown at full price. A session on Rox's own free
  model was marked as partly unpriced at the end of each turn.
- A long session got no new report: the list of its calls outgrew the size limit
  of a stored value.
- A stored report still showed the cost of child sessions after the package lost
  the permission to read them.

## Root cause

Two functions made the same stored report. The first read of the header and the
agent tool used one without child sessions and budget, the end of a turn used
the other, and each lacked something the other had. Both read `ai_pricing`
instead of `ai_effective_pricing`. A stored report was returned as it was, and
only the owner's is made again when a turn ends.

Usage that came through the Anthropic gateway had no session in its session
column, only in the general `entity` column, which has no index.

## Fix

- One function makes the report for the header and the agent tool, on every read.
  Nothing is stored and the handler at the end of a turn is gone. Reports stored
  earlier stay in the table and are not read.
- Each child session gets an access decision of its own. A session the grant does
  not cover is left out, with the sessions it started.
- The report uses the effective prices and knows the free model. A model without
  a cache price counts as unpriced instead of free.
- The gateway records the session. Older rows are found by `entity` through a new
  partial index.
- A report lists at most 500 steps. The first one holds the older ones together.
- The header shows nothing and the panel says so when a report cannot be made.
  Before, a failed read would have thrown in the header.

Recording the session has a second effect: gateway usage of a user-owned bot now
counts as that bot's, as `for_bot_sessions` intends.

## How it was found

Reading the merged extension runtime and comparing the two functions.

## Prevention

A test covers a child session, a budget, a discount, a cache price, the free
model, a second read after new usage, a session of 3,000 calls, older rows
without a session, a narrowed grant and a person without access. Another covers
the page when the report fails.

## Prior art

- #36 of the previous repository (`e24c0446ea`) added the first calculation and
  `ad065bb799` the second one beside it.
- [#121](https://github.com/rox-one/rox/pull/121): a report is made only after
  the access check. Its rule that a stored one stays readable is dropped here.
