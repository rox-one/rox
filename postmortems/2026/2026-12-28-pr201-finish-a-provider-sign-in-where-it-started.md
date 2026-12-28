---
pr: 201
title: "fix(auth): finish a provider sign-in where it started"
date: 2026-12-28
area: "auth"
crates:
  - "authentication_service"
  - "apps/web"
paths:
  - "services/authentication_service/src/api/login.rs"
  - "services/authentication_service/src/api/login/sso.rs"
  - "services/authentication_service/src/api/login/sso/browser.rs"
  - "services/authentication_service/src/api/login/sso/browser/test.rs"
  - "services/authentication_service/src/api/oauth/oauth_redirect.rs"
  - "services/authentication_service/src/api/oauth/oauth_redirect/tests.rs"
  - "services/authentication_service/src/api/oauth2.rs"
  - "services/authentication_service/src/api/oauth2/github.rs"
  - "services/authentication_service/src/api/oauth2/google.rs"
  - "services/authentication_service/src/api/oauth2/login.rs"
  - "services/authentication_service/src/api/oauth2/microsoft.rs"
  - "services/authentication_service/src/api/oauth2/test.rs"
  - "services/authentication_service/src/api/utils.rs"
  - "services/authentication_service/AGENTS.md"
  - "docs/agent-guide/login.md"
  - "apps/web/src/lib/core/auth/AGENTS.md"
  - "apps/web/src/lib/core/auth/sso-attempt.ts"
  - "apps/web/src/lib/core/auth/sso-attempt.test.ts"
  - "apps/web/src/features/auth/auth.tsx"
  - "apps/web/src/features/auth/create-app-auth-context.ts"
  - "apps/web/src/features/auth/useSsoLogin.ts"
  - "apps/web/src/features/auth/useSsoLogin.test.ts"
  - "apps/web/src/features/auth/core/post-auth-target.ts"
  - "apps/web/src/features/auth/core/post-auth-target.test.ts"
  - "apps/web/src/features/auth/queries/auth-requests.ts"
  - "apps/web/src/features/auth/queries/auth-requests.test.ts"
severity: internal
source: written
---

# fix(auth): finish a provider sign-in where it started

[#201](https://github.com/rox-one/rox/pull/201).

## Symptom

None reported.

## Root cause

The state sent through the provider held where to return, and not which attempt
the return belongs to.

## Fix

- `/login/sso` marks the browser with a cookie and sends the mark's hash in the
  state. `/oauth/redirect` sets session cookies when the two match. Otherwise a
  page goes back to sign-in with `sso_error=failed`, and a return with a session
  code goes on to its app without cookies.
- The web app adds `sso_attempt` to a return address that will carry a session
  code, and redeems the code when that attempt is its own.
- `/oauth2/{provider}/callback` takes only the signed state of an account link.
  Nothing started a sign-in that returned there.

Installed apps keep working: the phone apps start and finish inside one sign-in
sheet, and the server still answers a return address without `sso_attempt`.

## How it was found

Review of the sign-in routes while adding the desktop sign-in.

## Prevention

`login/sso/browser/test.rs`, `oauth_redirect/tests.rs`, `sso-attempt.test.ts`
and `auth-requests.test.ts` cover the same browser, another one, two tabs and an
expired attempt.

## Prior art

- `2026-12-10-pr686-finish-an-inbox-connect-only-in-the-browser-that-consented.md`:
  the same rule for connecting an inbox.
- `2026-12-28-pr143-return-sign-in-to-the-page-or-app-that-asked.md`: which
  return addresses each app uses.
- `2026-12-28-pr184-redeem-sign-in-codes-only-for-the-page-that-asked.md`: the
  routes that redeem the codes.
