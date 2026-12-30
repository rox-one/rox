---
pr: 365
title: "fix(analytics): send events from a self-hosted site built with a key"
date: 2026-12-30
area: "analytics"
crates:
  - "web"
paths:
  - "apps/web/src/lib/analytics/analytics.ts"
  - "apps/web/src/lib/feature-flags/posthog-source.ts"
  - "apps/web/vite.base.ts"
  - "apps/web/vitest.config.ts"
severity: internal
source: written
---

# fix(analytics): send events from a self-hosted site built with a key

[#365](https://github.com/rox-one/rox/pull/365).

## Symptom

A self-hosted site built with a PostHog key sent no events at all, although the
key was in its bundle. It was noticed before such a build was published.

## Root cause

`analytics.ts` took `import.meta.env.DEV` to mean "the Vite dev server" and
turned PostHog off. `defineEnv` in `vite.base.ts` keeps `DEV` true in every
bundle with a same-origin backend, and a self-hosted release is one. The
runbook's check, the key being in `dist`, could not see it.

## Fix

In a bundle that keeps `DEV` the PostHog key decides, and the Vite dev server
gets an empty key. A local-only build labels its events `local` and does not
call PostHog's flags endpoint, whose request skips `before_send` and carried
the team's name and the first page's URL unhashed.

## How it was found

A trial build with a made-up key, opened in a browser, made no request to the
PostHog host. The flags request was found by reading every request body the
corrected build sent to a local receiver.

## Prevention

Tests cover a local-only bundle that keeps `DEV`, with and without a key, and a
flag source whose PostHog is started for events alone. The feature-flag tests
were in no test project; they run now. The runbook asks for requests seen in a
browser.

## Prior art

None found for a build that never starts PostHog. Ten postmortems mention
PostHog; the nearest are about server captures cut off by a closed connection
and a missing key in a test fixture.
