---
pr: 358
title: "fix(auth): list the devices a person is signed in on and sign them out"
date: 2026-12-28
area: auth
crates:
  - authentication_service
  - fusionauth
  - rox_auth
paths:
  - "apps/web/src/features/settings/rox-account/SecurityDevices.tsx"
  - "apps/web/src/features/settings/rox-account/__tests__/rox-account.test.tsx"
  - "apps/web/src/features/settings/rox-account/types.ts"
  - "apps/web/src/lib/i18n/locales/en/rox-account.ts"
  - "apps/web/src/lib/i18n/locales/ru/rox-account.ts"
  - "apps/web/src/lib/i18n/locales/translated-from.json"
  - "crates/clients/vendors/fusionauth/src/error/safe/test.rs"
  - "crates/clients/vendors/fusionauth/src/jwt.rs"
  - "crates/clients/vendors/fusionauth/src/jwt/sso.rs"
  - "crates/clients/vendors/fusionauth/src/jwt/test.rs"
  - "crates/clients/vendors/fusionauth/src/passwordless.rs"
  - "crates/clients/vendors/fusionauth/src/passwordless/test.rs"
  - "crates/clients/vendors/fusionauth/src/test.rs"
  - "crates/platform/auth/rox_auth/src/middleware/decode_jwt.rs"
  - "services/authentication_service/AGENTS.md"
  - "services/authentication_service/src/api/account_cabinet.rs"
  - "services/authentication_service/src/api/login/passkey_sign_in.rs"
  - "services/authentication_service/src/api/new_session.rs"
  - "services/authentication_service/src/api/new_session/test.rs"
  - "services/authentication_service/src/api/oauth/passwordless_callback.rs"
  - "services/authentication_service/src/api/session/desktop_sign_in.rs"
  - "services/authentication_service/src/api/utils.rs"
  - "services/authentication_service/src/service/login_sessions.rs"
  - "services/authentication_service/src/service/mod.rs"
severity: user-facing
source: written
---

# Account settings did not show or sign out other devices

[#358](https://github.com/rox-one/rox/pull/358)

## Symptom

"Active sessions" in the account settings listed only the current browser and
unfinished passkey setups. "Revoke all other sessions" answered success and
left every other signed-in device signed in, so a person with a lost computer
could believe it had lost access.

## Root cause

`/account/security` and `/account/sessions/*` read and wrote only
`rox_registration_sessions` and `webauthn_challenges`. The sessions that keep a
device signed in are FusionAuth refresh tokens, which these routes never asked
about. The page also swallowed a failed request.

## Fix

- `LoginSessions` lists the user's refresh tokens for this application and
  revokes them by id. The access token's `sid` names the caller's own, which
  stays. Without a `sid` nothing is ended and the answer is 409.
- Ending a session also ends the SSO sessions, or that browser could sign in
  again without a prompt. "All other" ends them before it reads the list.
- Email-code, passkey and desktop sign-ins send the `User-Agent` as the
  device's name, or their sessions would have none in the list.
- A session is ended only if it is in the caller's own list, and only from a
  signed-in device, not with an API key.
- A login server failure is reported: 503 when ending, `sessionsUnavailable`
  when listing. The page shows both and says that a signed-out device can work
  for up to an hour, until its access token expires. It also says that the list
  holds connected apps, which sign in through the same application, and devices
  signed out with `/logout`, whose refresh token lives on for up to 30 days.

## How it was found

Reading the account routes of an earlier bulk import against what the settings
page promises.

## Prevention

Tests run the routes against a fake login server and assert which tokens are
revoked. A route that says a session ended is tested against the system that
holds the session.

## Prior art

`POST /logout` ends SSO sessions and leaves refresh tokens alone on purpose:
a native app and the system browser can share one. The same sharing holds here,
so the caller's own token is never revoked. No earlier fix covers other devices.
