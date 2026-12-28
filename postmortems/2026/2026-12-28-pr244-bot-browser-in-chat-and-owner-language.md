---
pr: 244
title: "fix(bots): show the bot's browser in the chat and answer in the owner's language"
date: 2026-12-28
area: "bots"
crates:
  - "agent_inmem_core"
  - "web"
paths:
  - "crates/ai/sessions/agent_inmem/core/src/bot_context.rs"
  - "apps/web/src/features/bot-profile/browser/browser-status.tsx"
severity: user-facing
source: written
---

# fix(bots): show the bot's browser in the chat and answer in the owner's language

[#244](https://github.com/rox-one/rox/pull/244).

## Symptom

A personal bot answered in English to a message in another language, told its
owner that they were writing from a phone when they were at a computer, and a
working bot browser showed in the chat only as a line of text with a button.

## Root cause

- The fixed rules a bot gets in `bot_context.rs` said nothing about the language
  of an answer. The bot got its owner's interface language, but no rule to use it.
- The `ui.open` tool answers `no_client` when no app of the owner takes the
  request. Its description lists the possible reasons, a phone among them. The
  bot probably gave one of them as a fact. This is read from the code; the case
  was not reproduced.
- `BrowserStatus` drew the live screen in the full-size view and in a request
  for help, but not in the row of a working browser.

## Fix

- Two rules in `RULES`: answer in the language the owner writes in unless
  they ask for another, and never guess their device; give the link when something can't be opened for them.
- In the chat, the row of an open browser shows its live screen, with a button to
  hide it. It doesn't count as the owner watching, which a bot needs on a
  protected site: the full-size view still does. A native app, which can't show the screen, keeps the line of text.

## How it was found

A user report, then code reading.

## Prevention

`bot_context/test.rs` checks that both rules reach the bot. It can't check that a
model follows them. `browser-status.test.tsx` covers the screen in the chat,
hiding it, and the places that show none.

A later change closed the cause itself. A direct message carries no tab, so
`ui.open` always answers `no_client` in a bot's chat, from any device. Its
description now says so and no longer names a phone. The same change tells a bot
what to say when its browser isn't turned on.

## Prior art

None found for these three. Loosely related: #979, agents repeat a tool's wording
word for word, so every text an agent reads has to be true.
