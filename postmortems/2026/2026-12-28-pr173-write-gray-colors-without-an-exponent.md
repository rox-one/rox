---
pr: 173
title: "fix(theme): write gray colors without an exponent"
date: 2026-12-28
area: "theme"
crates:
  - "web"
paths:
  - "apps/web/src/features/theme/utils/colorUtil.ts"
  - "apps/web/src/features/onboarding/core/workspace-accent.test.ts"
severity: user-facing
source: written
---

# fix(theme): write gray colors without an exponent

[#173](https://github.com/rox-one/rox/pull/173).

## Symptom

A new person with the light theme could not leave the first screen of the
workspace setup: the button that applies the accent did nothing. The console
showed `undefined not allowed for Chroma in oklch()`.

## Root cause

Converting white to OKLCH gives a chroma of about `5e-16`, a rounding error.
`formatOklch` wrote it as it was, and colorjs.io 0.5 does not read numbers in
exponent notation. Nothing read such a string back until `readableAccent`
started to measure the accent against the page color. Its tests used a tinted
page, whose chroma has no exponent; the neutral theme came back afterwards.

## Fix

`formatOklch` writes a chroma below `1e-6` as `0`.

## How it was found

Signing up in a real browser on a local installation built from a feature branch.

## Prevention

`workspace-accent.test.ts` checks the accent on a white page.

## Prior art

None found: the other color postmortem (#557) is about colors of a provider's
calendars.
