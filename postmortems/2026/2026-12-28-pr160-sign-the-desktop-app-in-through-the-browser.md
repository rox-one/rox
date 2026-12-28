---
pr: 160
title: "fix(auth): sign the desktop app in through the browser, without an emailed code"
date: 2026-12-28
area: "auth"
crates:
  - "authentication_service"
  - "rox_cache_client"
  - "app"
  - "web"
paths:
  - "apps/web/src/features/auth/primitives/browser-sign-in.ts"
  - "apps/web/src/features/auth/primitives/passkey-sign-in.ts"
  - "apps/web/src/features/auth/queries/auth-requests.ts"
  - "apps/web/src/features/auth/views/desktop-sign-in-view.tsx"
  - "apps/web/tauri/src-tauri/src/desktop/browser_sign_in.rs"
  - "crates/clients/services/rox_cache_client/src/sign_in_grants.rs"
  - "services/authentication_service/src/api/login/passkey_sign_in.rs"
  - "services/authentication_service/src/api/new_session.rs"
  - "services/authentication_service/src/api/session/desktop_sign_in.rs"
severity: user-facing
source: written
---

# fix(auth): sign the desktop app in through the browser, without an emailed code

[#160](https://github.com/rox-one/rox/pull/160).

## Symptom

The desktop app asked for an emailed code from people whose account already had
a passkey. After the code, "Use passkey" answered "No passkey was created" and
never offered the passkey they had.

## Root cause

Two assumptions held for the website only.

- A passkey was a second step after the emailed code, so no passkey could
  replace the code.
- The app asked for the passkey from its own page. A passkey belongs to the
  website's domain, the app's page has another origin, and the app declares no
  associated domain, so the system had no passkey to offer.

The error text was the one for failing to create a passkey, reused where an
existing one was asked for.

## Fix

- The app opens the website in the system browser, where the passkey works, and
  the person confirms with one press. The website hands the app a one-time code
  through a loopback port (RFC 8252). The code is useless without a secret that
  never leaves the app (PKCE), lives a minute and works once.
- The website signs in with a passkey alone. The request names no address, so it
  tells nobody whether an address has an account. It follows the same rules as the
  other sign-ins: a blocked address and one its organization manages are refused.
- The page names the account it hands over and can switch to another. If the
  browser's account changed meanwhile, the server refuses.
- The emailed code returns to the same pages as the other sign-ins.
- Asking for a passkey and creating one have their own error texts.

## How it was found

A user report, then code reading. The whole flow was reproduced in Chromium
against a local stack.

## Prevention

- `desktop_sign_in/test.rs`: a code works once, and a wrong secret spends it.
- `passkey_sign_in/test.rs`: holding the device is not enough, and a revoked
  passkey, a blocked address and an organization's address are refused.
- `browser_sign_in/test.rs`: the app ignores a callback without its own state.
- `auth-view.test.tsx` and `desktop-sign-in-view.test.tsx`: the desktop sign-in
  leads to the browser, and nothing is sent before the press.

No test covers a passkey inside the app's own page, which still cannot work.

## Prior art

- [#118](https://github.com/rox-one/rox/pull/118): an old session cookie must
  not refuse a new sign-in; the new endpoints were checked with one.
- `2026-12-10-pr686-finish-an-inbox-connect-only-in-the-browser-that-consented.md`:
  a hand-over between two windows is bound to the one that started it.
- `2026-12-14-pr1418-keep-oauth-callbacks-out-of-native-logs.md`: callback
  addresses hold codes, so nothing here logs one.
- `2026-12-28-pr99-return-to-the-sign-in-page-after-sign-out.md`: signing out has
  to stay signed out, so the app does not open the browser by itself after it.
