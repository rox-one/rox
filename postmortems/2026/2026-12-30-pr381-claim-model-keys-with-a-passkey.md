---
pr: 381
title: "fix(settings): confirm a model key claim with a passkey and say when a change fails"
date: 2026-12-30
area: settings
crates:
  - "web"
paths:
  - "apps/web/src/features/auth/queries/auth-requests.ts"
  - "apps/web/src/features/settings/rox-account/ContactsDirectory.tsx"
  - "apps/web/src/features/settings/rox-account/InferenceKeys.tsx"
  - "apps/web/src/features/settings/rox-account/InferenceUsage.tsx"
  - "apps/web/src/features/settings/rox-account/RoxMail.tsx"
  - "apps/web/src/features/settings/rox-account/SecurityDevices.tsx"
  - "apps/web/src/features/settings/rox-account/StorageDrive.tsx"
  - "apps/web/src/features/settings/rox-account/TeamWorkspace.tsx"
  - "apps/web/src/features/settings/rox-account/__tests__/rox-account.test.tsx"
  - "apps/web/src/features/settings/rox-account/api.ts"
  - "apps/web/src/features/settings/rox-account/change-failed.ts"
  - "apps/web/src/lib/i18n/locales/en/rox-account.ts"
  - "apps/web/src/lib/i18n/locales/ru/rox-account.ts"
severity: user-facing
source: written
---

# Confirm a model key claim with a passkey

[#381](https://github.com/rox-one/rox/pull/381)

## Symptom

In Settings, **Claim key** did nothing unless the person had used a passkey in
the last 15 minutes. Failed changes to keys, passkeys, storage and the primary
sender said nothing either, and a failed load of keys, usage or the team page
looked like an empty page. A storage share between 932 and 1024 was refused,
and emptying the trash reset an unsaved share. **Open inbox** did nothing.

## Root cause

The service answers a claim with `reauth_required` until the session has a
fresh passkey check, and the page never ran one. The handlers had `finally` but
no `catch`, so the reason was lost. The claim also sent a `Cache-Control`
request header that the service's CORS rules do not allow from another origin.
The share was typed in units of 1024³ while the service caps it at 10¹² bytes,
and an effect copied each loaded snapshot over the draft.

## Fix

On `reauth_required` the client asks for the passkey and claims once more. An
account without a passkey is told to add one. Leaving the page closes the
prompt. Failed changes show a message and failed loads offer a retry. An
expired access token is renewed once. The share is in decimal gigabytes, and an
untouched share is sent exactly as stored.

## How it was found

Reading the account pages of an earlier import, page against server. Not tried
in a browser.

## Prevention

Tests cover the claim after `reauth_required`, a refused prompt, an account
without a passkey, the messages and the bytes sent for a share.

## Prior art

[#358](https://github.com/rox-one/rox/pull/358) and
[#93](https://github.com/rox-one/rox/pull/93): the account pages dropped the
outcome of a failed request.
