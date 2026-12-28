---
pr: 162
title: "fix(extensions): let people open the sessions their extensions start"
date: 2026-12-28
area: extensions
crates:
  - "document_storage_service"
  - "extensions"
paths:
  - "crates/extensions/extensions/src/outbound/caller_rights_pg.rs"
  - "services/document_storage_service/src/extensions_broker_calls.rs"
  - "services/document_storage_service/src/extensions_runtime.rs"
severity: user-facing
source: written
---

# Let people open the sessions their extensions start

[#162](https://github.com/rox-one/rox/pull/162)

## Symptom

- On a test stand, a session that an extension started or forked answered 401 to its own owner.
- In a personal profile `sessions.start` was refused with `forbidden`.
- `tasks.list` answered 200 with an empty list to everyone.

## Root cause

- The host calls insert `agent_session` with raw SQL and skipped
  `OwnedEntityRegistrar`, which writes the registry row and the owner's grant.
- `PgCallerRights` required a team for `sessions.start`. A personal profile has
  none.
- The list looked for `"fileType" = 'task'`. A task is an `md` document with the
  `task` row in `document_sub_type`.

All three were hidden: every call was refused earlier until #121 fixed the
grants, and no test used the real rights or a task as the product stores it.

## Fix

- `sessions.start` and `sessions.fork` register the session in the same
  transaction. A repeated `sessions.start` also repairs an earlier session.
- Without a team, `sessions.start` is the caller's own session. A named team
  still needs membership, a project still needs access, and an unreadable
  `teamId` is now `invalid_input`.
- An agent that is not built in, the caller's, or their team's answers
  `not_found`. The check was missing, and an openable session made it matter.
- `tasks.list` starts from the documents the person can open and keeps the tasks.
- Nothing runs a session that an extension creates, and the task package reports
  a started session as handed over and moves the task to in progress. Until
  something does, `sessions.start` and `sessions.fork` answer
  `capability_unavailable` before they write anything (`runs_sessions`).

## Prior art

- #121: the grants of extension calls.
- #6538: sessions are registered with their owner when they are created.
- `2026-12-10-pr425`: a task is a document subtype.

## Lesson

A raw insert into a table whose owner is another domain also skips the steps
that make the row usable. Test host calls with the real rights adapter and read
the result the way the product does.

## Still open

Running these sessions through the harness service, which then turns
`runs_sessions` on.
