---
pr: 387
title: "fix(analytics): keep site events in builds without ad tag ids"
date: 2026-12-30
area: analytics
crates:
  - "web"
paths:
  - "apps/web/src/lib/analytics/analytics.test.ts"
  - "apps/web/src/lib/analytics/analytics.ts"
  - "apps/web/src/lib/analytics/providers.ts"
severity: internal
source: written
---

# Keep site events in builds without ad tag ids

[#387](https://github.com/rox-one/rox/pull/387)

## Symptom

- A build with a PostHog key but without `VITE_ROX_GA_ID` sent no sign-in
  identity and no page views to PostHog. Signing out did not reset PostHog, so
  the next account in that browser continued the previous identity.
- A page first opened on a private call lost the same calls after the person
  moved on in the app, because the tags are not loaded there.
- Local-only bundles were not affected. They skip the ad tags on purpose.

## Root cause

- The Google tag and Meta pixel ids became optional build variables, and
  `providers.ts` stopped loading the scripts when an id is missing. The global
  `gtag` and `fbq` functions then never exist.
- `identify`, `pageView` and `reset` still called `gtag` first, in the same
  `try` block as PostHog. The `ReferenceError` was logged and skipped the rest.

## Fix

- The Google and Meta calls run only when their function exists on the page.
  Neither depends on the other.
- Ad conversions are sent only when the build has a Google Ads id.

## How it was found

- Reading the change that made the ids optional, during a review of earlier
  merged work. The review of the fix found the private call case.

## Prevention

- A test loads the module without the two globals, and checks
  that PostHog still gets the identity, the page view and the reset. It fails on
  the old code.

## Prior art

- [macro-inc/macro#7118](https://github.com/macro-inc/macro/pull/7118): a
  missing `fbq` in the desktop app would have skipped the same PostHog calls.
  Lesson: an optional script needs a guard at every call.
- [#365](https://github.com/rox-one/rox/pull/365): PostHog was silent in
  self-hosted builds for another reason, in the same file.
