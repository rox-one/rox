---
pr: 184
title: "fix(auth): redeem sign-in codes only for our own page, apps and programs"
date: 2026-12-28
area: "auth"
crates:
  - "authentication_service"
paths:
  - "services/authentication_service/src/api/middleware/refuse_foreign_page.rs"
  - "services/authentication_service/src/api/middleware/refuse_foreign_page/test.rs"
  - "services/authentication_service/src/api/middleware/mod.rs"
  - "services/authentication_service/src/api/oauth.rs"
  - "services/authentication_service/src/api/session.rs"
  - "services/authentication_service/src/api/session/session_login.rs"
  - "apps/web/src/lib/service-clients/service-auth/openapi.json"
  - "apps/web/src/lib/service-clients/service-auth/generated/client.ts"
  - "packages/sdk/specs/auth.json"
  - "packages/sdk/generated/auth/types.gen.ts"
severity: internal
source: written
---

# fix(auth): redeem sign-in codes only for our own page, apps and programs

[#184](https://github.com/rox-one/rox/pull/184).

## Symptom

None reported. Two routes that trade a sign-in code for a session,
`GET /oauth/passwordless/{code}` and `GET /session/login/{session_code}`, did not
look at who sent the request.

## Root cause

The routes were written for `fetch` calls of the sign-in page and the apps, but
nothing on the server said so. The emailed code also kept a redirect answer from
the time its email carried a link; the email has shown only the code since.

## Fix

One middleware, `refuse_foreign_page`, stands before both routes. It accepts a
script request of a page on our own origins, the apps' HTTP client, and callers
that are not browsers. Everything else gets 403 before the code is counted or
read, so the code stays good for the page that asked.

## How it was found

Review of the sign-in routes while adding the desktop sign-in.

## Prevention

`refuse_foreign_page/test.rs` lists each kind of caller, allowed and refused, and
checks that a refused one gets no cookie.

## Prior art

- `2026-12-11-pr985-refuse-cookie-socket-handshakes-from-foreign-pages.md`: CORS
  does not cover every browser request, so the server checks the origin itself.
- `2026-12-11-pr870-sign-in-only-existing-accounts-at-the-mcp-email-form.md`: a
  service redeems emailed codes server to server, so callers without browser
  headers keep working.
- `2026-12-10-pr686-finish-an-inbox-connect-only-in-the-browser-that-consented.md`:
  a sign-in step finishes only where it was started.
