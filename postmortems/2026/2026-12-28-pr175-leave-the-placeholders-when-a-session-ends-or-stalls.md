---
pr: 175
title: "fix(auth): leave the placeholders when a session ends or stalls"
date: 2026-12-28
area: "auth"
crates:
  - "apps/web"
paths:
  - "apps/web/src/components/app/SessionExpiredRedirect.tsx"
  - "apps/web/src/features/onboarding/onboarding.tsx"
  - "apps/web/src/features/onboarding/views/onboarding-pending-view.test.tsx"
  - "apps/web/src/features/onboarding/views/onboarding-pending-view.tsx"
  - "apps/web/src/lib/i18n/locales/en/sign-in.ts"
  - "apps/web/src/lib/i18n/locales/ru/sign-in.ts"
  - "apps/web/src/lib/i18n/locales/translated-from.json"
  - "apps/web/src/lib/queries/auth/user-info.test.ts"
  - "apps/web/src/lib/queries/auth/user-info.ts"
  - "apps/web/src/lib/service-clients/service-auth/client.ts"
  - "apps/web/src/routes/BasePath.test.tsx"
  - "apps/web/tests/ui/auth/fixture.tsx"
  - "docs/agent-guide/login.md"
severity: user-facing
source: written
---

# fix(auth): leave the placeholders when a session ends or stalls

[#175](https://github.com/rox-one/rox/pull/175).

## Symptom

Two ways to stay on gray placeholders with nothing to press. The desktop app
opened with a session the server had ended and never reached sign-in. After
signing in, an account request that got no answer held the screen for good.

## Root cause

- `SessionExpiredRedirect` asked the router for the sign-in page and reloaded
  at once. The router writes the address only after its transition settles, so
  the reload restarted the signed-in page without a session.
- Every refetch of the account joins the request already under way. One that
  never settles therefore also stopped the 5 second retry.

## Fix

- The desktop and phone apps write the sign-in address themselves before the
  reload, as sign-out already did.
- The account request fails after 20 seconds, so the existing retry runs.
- After 10 seconds the placeholders are joined by a `Try again` button.

## How it was found

Driving the built app page against a local server with an ended session, and
with each request of the sign-in held back in turn.

## Prevention

`BasePath.test.tsx` reads the address at the moment of the reload, instead of the
router call. `user-info.test.ts` holds the first request open and expects a second
one. `onboarding-pending-view.test.tsx` covers the button.

## Prior art

- `2026-12-28-pr143-return-sign-in-to-the-page-or-app-that-asked.md`: chose where
  an ended session goes, and kept the router call before the reload.
- `useLogout` in `lib/core/auth/logout.ts` already wrote the address directly for
  the same reason, without a postmortem.
- `lib/core/auth/session-refresh.ts` bounds the session refresh, because a native
  request can stay open forever after the computer wakes.
