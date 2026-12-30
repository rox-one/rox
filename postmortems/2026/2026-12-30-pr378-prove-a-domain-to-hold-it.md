---
pr: 378
title: "fix(publishing): let an owner add a domain that a stranger claimed without proof"
date: 2026-12-30
area: publishing
crates:
  - "channels_core"
  - "channels_outbound"
  - "rox_db_client"
  - "web"
paths:
  - "apps/web/src/lib/i18n/locales/en/rox-account.ts"
  - "apps/web/src/lib/i18n/locales/ru/rox-account.ts"
  - "crates/comms/channels/core/src/public_profiles.rs"
  - "crates/comms/channels/outbound/src/public_profiles.rs"
  - "crates/comms/channels/outbound/src/public_profiles/test.rs"
  - "crates/rox_db/rox_db_client/migrations/20261230054826_claim_publication_hostnames_by_proof.sql"
severity: user-facing
source: written
---

# Hold a domain only by proof

[#378](https://github.com/rox-one/rox/pull/378)

## Symptom

Anyone could add a domain name they do not own to their account. Its real owner
was then told that the domain is already registered, with no way out. A domain
that changed hands stayed with the account that verified it first.

## Root cause

`hostname` was unique over all rows, the claims without a DNS proof included,
and a claim never expires.

## Fix

- Each owner may claim a hostname once, and one claim on it can be verified.
- Verifying a claim fails the previous verified one, because the DNS record
  shows who controls the domain now. The failed claim gets a new token, so an old
  record left in DNS can't take the domain back.
- Public pages read only the verified claim.

## How it was found

Reading the merged publishing code.

## Prevention

A database test claims one hostname for two owners and proves both in turn. The
service test does the same through the service.

## Prior art

- [#377](https://github.com/rox-one/rox/pull/377): act on a DNS answer only when
  there is one.
- [#5086](https://github.com/macro-inc/macro/pull/5086): domain uniqueness as a
  partial index over the rows that qualify.
