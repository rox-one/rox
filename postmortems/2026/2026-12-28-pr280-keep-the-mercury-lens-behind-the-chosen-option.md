---
pr: 280
title: "fix(theme): keep the Mercury lens behind the chosen option"
date: 2026-12-28
area: "theme"
crates:
  - "web"
paths:
  - "apps/web/src/components/ui/motion/selection-lens.ts"
  - "apps/web/src/components/ui/motion/selection-lens.test.ts"
severity: user-facing
source: written
---

# fix(theme): keep the Mercury lens behind the chosen option

## Symptom

In the Mercury theme the backing of the chosen section sometimes stopped beside
it after a click, by up to 26 px, and stayed there until the next one.

## Root cause

A navigation button shrinks while pressed. The lens measured it in that state,
so the next size report, which the lens itself causes as it changes width, gave
another goal and cut the trip short. Stopping an animation of the library
schedules one more write of the value it was stopped at, and that landed on top
of the place set right after the stop.

## Fix

The option is measured at its full size, with the scale of the press taken out.
The lens gets its goal as its own style at once, and the trip is an animation of
the browser over that, which leaves nothing behind when it is cancelled.

## How it was found

A check of the built site in a WebKit engine: 3 of 21 clicks were visibly off.
Chromium showed the same with a group of plain buttons that shrink on a press.

## Prevention

Tests cover a pressed option and a trip that a resize cuts short; both fail on
the old code. Set the end state first and animate over it, rather than let the
animation deliver it.

## Prior art

None for this cause. Related:

- [#1528](2026-12-14-pr1528-pin-the-prompt-only-once-it-leaves-the-view-with-a-morph-that-always-finishes.md):
  a morph stuck half way got fixed end states and an animation that always lands.
