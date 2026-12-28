---
pr: 190
title: "fix(marketing): keep home page cards full width on phones"
date: 2026-12-28
area: "marketing"
crates:
  - "marketing"
paths:
  - "apps/marketing/src/features/marketing/views/home-page.css"
  - "apps/marketing/scripts/verifyHomepage.ts"
severity: user-facing
source: written
---

# fix(marketing): keep home page cards full width on phones

[#190](https://github.com/rox-one/rox/pull/190).

## Symptom

On phones and tablets several cards of the home page were a fraction of the
screen wide, and the text inside them was squeezed and clipped.

## Root cause

`home-page.css` set the column span of each card kind outside any media query.
After the shared page styles moved to `page.css`, these rules were more specific
than its narrow-screen rule that gives every card the full row, so they won.

## Fix

The spans per kind apply only from 1024 px, and for four kinds from 768 px.
Narrower screens use the shared rule.

## How it was found

Looking at phone screenshots of the published page. The checks before publishing
covered page overflow, which clipped text inside a card does not cause.

## Prevention

`scripts/verifyHomepage.ts` fails the build when a card is narrower than the grid
at 390 px. Tablet widths have no automatic check.

## Prior art

- #1544: a phone layout guarded by a browser test that measures element widths.
- #57: a rule that sorted later won silently and was confirmed in the built CSS.
