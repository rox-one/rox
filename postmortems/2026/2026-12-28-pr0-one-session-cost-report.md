---
pr: 0
title: "fix(extensions): show one, current cost report of a session"
date: 2026-12-28
area: extensions
crates:
  - "document_storage_service"
paths:
  - "services/document_storage_service/src/extensions_runtime.rs"
  - "services/document_storage_service/src/extensions_events_scheduler.rs"
  - "services/document_storage_service/src/extensions_dispatcher.rs"
severity: user-facing
source: written
---

# Show one, current cost report of a session

[#0](https://github.com/rox-one/rox/pull/0)

## Symptom

- After an agent asked for the cost of a session, its header lost the child
  sessions and the budget until the next turn ended.
- A person looking at a session of someone else kept the first cost they saw,
  however long the session went on.
- Models with a discount were shown at full price. A session on Rox's own free
  model was marked as partly unpriced at the end of each turn.
- A long session got no new report: the list of its calls outgrew the size limit
  of a stored value.

## Root cause

Two functions made the same stored report. The first read of the header and the
agent tool used one without child sessions and budget, the end of a turn used
the other, and each lacked something the other had. Both read `ai_pricing`
instead of `ai_effective_pricing`. A stored report was returned as it was, and
only the owner's is made again when a turn ends.

## Fix

- One function makes the report for the header, the agent tool and the end of a
  turn. It uses the effective prices, the recorded cache prices where a model
  has them, and knows the free model.
- Reading a report makes it again. The stored one is the answer only when a new
  one cannot be made, for example after access to the session ended.
- The report leaves out the list of single calls, which nothing shows.
- Usage is found by its session column, which has an index. The other column it
  searched has none, so each report read the whole usage table.

## How it was found

Reading the merged extension runtime and comparing the two functions.

## Prevention

A test covers a child session, a budget, a discount, a cache price, the free
model, a second read after new usage, and a person without access.

## Prior art

- #36 of the previous repository (`e24c0446ea`) added the first calculation and
  `ad065bb799` the second one beside it.
- [#121](https://github.com/rox-one/rox/pull/121): a report is made only after
  the access check, and a stored one stays readable.
