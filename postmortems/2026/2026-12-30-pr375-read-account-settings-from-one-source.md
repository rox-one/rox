---
pr: 375
title: "fix(auth): read every account setting from the shared settings"
date: 2026-12-30
area: "auth"
crates:
  - "authentication_service"
  - "teams_core"
  - "teams_outbound"
paths:
  - "Cargo.lock"
  - "crates/accounts/teams/core/src/team_service/invite_link_v2.rs"
  - "crates/accounts/teams/outbound/Cargo.toml"
  - "crates/accounts/teams/outbound/src/pg_invite_link_v2.rs"
  - "crates/accounts/teams/outbound/src/team_repo.rs"
  - "services/authentication_service/src/api.rs"
  - "services/authentication_service/src/api/account_cabinet.rs"
  - "services/authentication_service/src/api/oauth/passwordless_callback.rs"
  - "services/authentication_service/src/service/account_state/backfill.rs"
  - "services/authentication_service/src/service/inference_keys.rs"
  - "services/authentication_service/src/service/inference_usage.rs"
  - "services/authentication_service/src/service/webauthn.rs"
severity: internal
source: written
---

# fix(auth): read every account setting from the shared settings

[#375](https://github.com/rox-one/rox/pull/375).

## Symptom

None reported. Where a value lives only in `APP_SECRETS_JSON`, inference usage
is asked for without the management token and answers 503, although keys work.
Teams are created without a v2 invite link although the flag and keys are set,
`ROX_REQUIRE_PASSKEY` does nothing, and the WebAuthn origin and account state
backfill settings are ignored.

## Root cause

These readers called `std::env::var`, which does not see the bundle, while
their neighbours used `rox_env_var`. Earlier fixes moved one reader of a pair
and left the other: the key client but not the usage client, the invite routes
but not the team repository. The usage client also kept its own copy of the
token the key client's configuration already holds.

## Fix

- The usage client takes the token from the shared Core configuration.
- One loader in `teams_outbound` reads the invite keyring for the routes, the
  account page and the team repository. The core crate reads no environment.
- The passkey, WebAuthn, invite flag and backfill settings use `rox_env_var`.

## How it was found

A code review of the account system's merged pull request.

## Prevention

When moving one reader to `rox_env_var`, search for the setting's name and move
all of them. Clippy already bans `std::env::var`; it runs in `just check full`.
No test sets a bundle, because that needs a process-wide environment change.

## Prior art

No postmortem covers it. [#1](https://github.com/rox-one/rox/pull/1) moved the
invite routes and left the team repository; `8f2eeb4544` moved the key client
and left the usage client.
