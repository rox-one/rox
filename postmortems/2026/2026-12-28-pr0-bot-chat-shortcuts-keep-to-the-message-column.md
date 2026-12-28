---
pr: 0
title: "fix(channels): keep a bot's shortcuts in the message column"
date: 2026-12-28
area: "channels"
crates: []
paths:
  - "apps/web/src/features/bot-profile/browser/chat-browser.tsx"
  - "apps/web/tests/functional/bot-chat-shortcuts.spec.ts"
  - "apps/web/tests/functional/bot-chat-shortcuts/fixture.tsx"
  - "apps/web/tests/functional/bot-chat-shortcuts/index.html"
  - "apps/web/tests/functional/vite.config.ts"
severity: user-facing
source: written
---

# fix(channels): keep a bot's shortcuts in the message column

[#0](https://github.com/rox-one/rox/pull/0).

## Symptom

In a personal bot's chat, the row of links to its profile (activity, schedule,
memory and so on) sat at the left edge of a wide pane, while the messages and
the composer stood in a centered column.

## Root cause

The row's wrapper combined `macro-message-width` with `max-w-full`. The first
caps the column at 920px, the second set `max-width: 100%` and won, so the
wrapper filled the pane and `items-center` had nothing to center.

## Fix

The wrapper uses `macro-message-width` alone. That utility already sets
`width: 100%` and `max-width: 100%` below 640px.

## How it was found

A user report with a screenshot of a wide window.

## Prevention

`bot-chat-shortcuts.spec.ts` compares the row's box with the composer's in a
1400px pane, and checks that the row stays inside narrow panes and a phone.

## Prior art

- [macro-inc/macro#6245](https://github.com/macro-inc/macro/pull/6245): the
  agent transcript left the 920px column because of its own width classes; the
  column's utility is used alone.
