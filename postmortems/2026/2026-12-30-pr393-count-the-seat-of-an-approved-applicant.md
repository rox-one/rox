---
pr: 393
title: "fix(teams): count the seat of an approved applicant and refuse closed accounts"
date: 2026-12-30
area: teams
crates:
  - authentication_service
  - teams_core
  - teams_inbound
  - teams_outbound
paths:
  - "apps/web/src/features/settings/rox-account/TeamWorkspace.tsx"
  - "apps/web/src/lib/i18n/locales/en/rox-account.ts"
  - "apps/web/src/lib/i18n/locales/ru/rox-account.ts"
  - "apps/web/src/lib/i18n/locales/translated-from.json"
  - "crates/accounts/teams/core/src/team_service/applications.rs"
  - "crates/accounts/teams/inbound/src/axum_router/applications.rs"
  - "crates/accounts/teams/outbound/src/pg_team_applications.rs"
  - "crates/accounts/teams/outbound/src/team_repo/test.rs"
  - "services/authentication_service/src/api/account_cabinet.rs"
  - "services/authentication_service/src/service/owner_membership.rs"
  - "services/authentication_service/src/service/owner_services.rs"
  - "services/authentication_service/src/service/owner_services/test.rs"
severity: internal
source: written
---

# fix(teams): count the seat of an approved applicant and refuse closed accounts

[#393](https://github.com/rox-one/rox/pull/393)

## Symptom

Approving a request to join from the account page added the member and left the
team's seat count as it was, so a later removal took it below the number of
members. The new member was not added to the channels everyone in the team joins.
A closed or suspended account could be approved on both approval routes, and a
request could be sent to an archived team. The owner panel could make an account
lend storage to a team it is not in, which blocks that account from lending to
its own team.

No screen sends join requests yet, so only direct API calls could hit the first
three.

## Root cause

The account page had its own copy of the membership insert, without the steps
the owner panel's command takes. The account status was checked only in that
command. The owner's storage command checked that the account exists, not that
it belongs to the team.

## Fix

The account page seats an applicant through the owner panel's code, which checks
the account, adds the team channels, clears the open invite and recounts the
seats. The teams repository refuses an applicant whose account is not active and
a request to an archived team. The owner's storage command holds the team row
from the membership check to the write, like lending from the account page.

## How it was found

Code review of the merged account page against the owner panel. Review of the
first version found that a shared lock on the applicant's account could deadlock
two teams approving the same person, and that a busy account answered 500.

## Prevention

The account page test now approves a closed account and compares the seat count
with the members. The storage test repeats the command after the member left.
Three approval paths remain; the one in the teams repository still does not add
the team channels, and no approval records the event of a new member.

## Prior art

- [#362](https://github.com/rox-one/rox/pull/362): the account page's copy of
  joining by link skipped steps in the same way.
- [#372](https://github.com/rox-one/rox/pull/372): named the missing membership
  check of the owner's storage command.
- [#144](https://github.com/rox-one/rox/pull/144): a check for closed accounts
  has to reach every sibling path.
