---
pr: 369
title: "fix(channels): show tasks created in a channel to its other members"
date: 2026-12-30
area: "channels"
crates:
  - "web"
paths:
  - "apps/web/src/features/channel/Tasks/ChannelTasksTab.tsx"
  - "apps/web/src/features/channel/Tasks/core/channel-tasks.ts"
  - "apps/web/src/features/channel/Tasks/core/channel-tasks.test.ts"
  - "apps/web/src/lib/i18n/locales/en/channel-view.ts"
  - "apps/web/src/lib/i18n/locales/ru/channel-view.ts"
  - "docs/agent-guide/channels.md"
severity: user-facing
source: written
---

# fix(channels): show tasks created in a channel to its other members

[#369](https://github.com/rox-one/rox/pull/369)

## Symptom

- A task created in the Tasks tab of a private channel or a direct message was
  shared with the author's whole team. Its text names the conversation.
- A task created in a channel's Tasks tab was listed only in the browser that
  created it. Other members, and its author on another device, did not see it.
- After its circle was ticked in the tab, a task kept that state there even when
  someone reopened it elsewhere. A failed save showed two messages.
- Tasks attached before the 50 newest attachments were missing without a hint.

## Root cause

The tab left `shareWithTeam` out unless the channel was a team channel, and the
server reads a missing value as true.

The link between a new task and its channel was an id in `localStorage`. The
server was asked only for the 100 most recently updated tasks, and the browser
kept those naming the channel; a new task did not name it. The tab kept its own
copy of a ticked state, although the shared save already updates the row, and
removed it only when the save failed. The tab read the first page of attachments
and never asked for the next.

## Fix

The tab always sends `shareWithTeam`, true only for a team channel, and gives the
channel edit access to the new task, the level a team gets on its tasks, so
members can complete it. A task from another conversation therefore no longer gets
a team task number. Tasks created before this keep their team access.

A new task gets the channel as its Source, the property meant for where a task
came from, and the tab asks the server for tasks with that Source.
Ids saved by the earlier version are still read. The circle shows the task's own
status. **Load More** reads the next pages, and the rows already shown stay while
it does.

## How it was found

Reading pull request 321, which was merged without a review; the team access was
found by the review of this fix.

## Prevention

A test covers the server filter. Sharing at creation has no test: the tab has no
seam for it without mocking its modules.

## Prior art

- [macro-internal#1507](https://github.com/macro-inc/macro-internal/pull/1507):
  state that must follow the user moved from the browser to a server record.
- [macro-internal#724](https://github.com/macro-inc/macro-internal/pull/724) and
  [macro-internal#1265](https://github.com/macro-inc/macro-internal/pull/1265):
  a second copy of a saved value outlived the value it stood for.
- [macro#13692](https://github.com/macro-inc/macro/pull/13692): a filter over the
  first page missed items, so it moved into the query.
