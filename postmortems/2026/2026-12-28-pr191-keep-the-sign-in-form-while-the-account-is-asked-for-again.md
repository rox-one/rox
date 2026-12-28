---
pr: 191
title: "fix(auth): keep the sign-in form while the account is asked for again"
date: 2026-12-28
area: "auth"
crates:
  - "apps/web"
paths:
  - "apps/web/src/features/auth/create-app-auth-context.ts"
  - "apps/web/src/lib/core/context/user.test.ts"
  - "apps/web/src/lib/core/context/user.ts"
  - "apps/web/src/routes/Root.tsx"
severity: user-facing
source: written
---

# fix(auth): keep the sign-in form while the account is asked for again

[#191](https://github.com/rox-one/rox/pull/191).

## Symptom

A signed-out person was typing an email when the network dropped and returned.
The form went away until the account request was answered. The site's root
showed nothing at all, and `/login` showed placeholders.

## Root cause

A signed-out account request answers 401, so its query holds an error and no
data. Asking again clears the error, and the query then looks like a first load.
Both pages take the form down for a first load.

## Fix

`createSteadyIsAuthenticated` keeps "signed out" while the query is asked again.
Only a sign-in under way, or an answer with an account, replaces the form. The
site's root reads the account only once its query has data, because reading it
earlier suspends the page.

## How it was found

Following the account query's states by hand after an ended session. In a
browser, with the second request held open, the form was gone on both pages
before the fix and stayed, with the typed email, after it.

## Prevention

`user.test.ts` runs the real query client: a 401, then a second request that gets
no answer, then one that fails. It also checks that a sign-in still leaves the
form.

## Prior art

- `2026-12-28-pr175-leave-the-placeholders-when-a-session-ends-or-stalls.md`:
  the same account request without an answer, after a session ended.
- `2026-12-11-pr922-keep-the-open-crm-settings-page-and-unsaved-rules-edit-through-a-remount.md`:
  a query that loads again must not take down a page with unsaved typing.
