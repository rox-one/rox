---
pr: 209
title: "fix(extensions): show that an agent has not answered and start it once"
date: 2026-12-28
area: extensions
crates: []
paths:
  - "apps/web/src/extensions/rox.team-tasks/core/starts.ts"
  - "apps/web/src/extensions/rox.team-tasks/core/delegate.ts"
  - "apps/web/src/extensions/rox.team-tasks/index.ts"
severity: user-facing
source: written
---

# Show that an agent has not answered and start it once

[#209](https://github.com/rox-one/rox/pull/209)

## Symptom

With the agent's computer off, "Delegate to agent" showed nothing for almost two
minutes. The button stayed active, and each press in the task panel asked for
another run, so the work could be done twice once the computer was back. From
the row menu the action was reported as failed after 10 seconds while the start
went on. The message at the end did not mention the computer.

## Root cause

The page was written when a start answered at once. A real start waits for the
agent's computer. The panel made a new idempotency key for every press, only its
own button knew about the wait, and the extension host stops any handler after
10 seconds and counts that against the extension.

## Fix

- One store holds the tasks whose start has no answer. The panel and the card
  show the wait and lock the button, and no other place can start a second run.
- The key of a start is stored until the run is linked to the task or the server
  refuses it. A repeat sends the same key, also after a reload of the page.
- The menu action and the command wait 3 seconds, then open the panel and tell
  the outcome when it is known.
- An unanswered start is told in plain words.

## How it was found

A run of the feature on a test stand with the agent's computer switched off.

## Prevention

Tests cover the wait, a second press, the key after an unanswered start, after a
reload, after a failure that follows the start and after a refusal, and a menu
action that outlasts the host's limit.

## Prior art

- [#189](https://github.com/rox-one/rox/pull/189) made starts real and answers a
  repeat of the same key with the same run.
- [#199](https://github.com/rox-one/rox/pull/199): a refused action says why and
  does not switch the extension off. A timeout still counted as a fault.
