---
pr: 388
title: "fix(email): read the inbound and mailbox settings from the shared settings"
date: 2026-12-30
area: "email"
crates:
  - "email_service"
paths:
  - "services/email_service/src/composition/api.rs"
  - "services/email_service/src/outbound/rox_provisioning.rs"
severity: internal
source: written
---

# fix(email): read the inbound and mailbox settings from the shared settings

[#388](https://github.com/rox-one/rox/pull/388).

## Symptom

None reported. Where `ROX_INBOUND_HMAC_SECRET` lives only in
`APP_SECRETS_JSON`, every signed inbound delivery is refused as unauthorized.
Where `ROX_MAIL_PROVISION_HOST_VERIFIED` lives only there, the mailbox
provisioner refuses its host as unverified; no production code calls that
provisioner yet.

## Root cause

Both readers called `std::env::var`, which does not see the bundle, while the
rest of the service reads its configuration through `rox_config` and
`rox_env_var`. A missing value is a valid state for both, so nothing is logged
at startup.

## Fix

Both use `rox_env_var::maybe_read_env`, which looks in the bundle first and
then in the process environment. Nothing changes where the values are plain
environment variables.

## How it was found

A code review of the merged import that added both readers.

## Prevention

Clippy bans `std::env::var`, but plain `just check` does not run it. Two
readers without a lint exemption remain on purpose: the staff list in `rox_user_id`, whose dependencies the
native app locks, and the session cookie scope in `rox_auth`, which is read on
each request. No test sets a bundle, because that needs a process-wide
environment change.

## Prior art

[#375](https://github.com/rox-one/rox/pull/375) moved the account settings the
same way.
