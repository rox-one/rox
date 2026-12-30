---
pr: 362
title: "fix(auth): bill the seat of a team joined from the account page"
date: 2026-12-30
area: auth
crates:
  - authentication_service
  - teams_core
  - teams_inbound
  - teams_outbound
paths:
  - "services/authentication_service/src/api/account_cabinet.rs"
  - "crates/accounts/teams/core/src/team_repo.rs"
  - "crates/accounts/teams/core/src/team_service/invite_link.rs"
  - "crates/accounts/teams/inbound/src/axum_router/test.rs"
  - "crates/accounts/teams/outbound/src/team_repo.rs"
  - "apps/web/src/features/settings/rox-account/TeamWorkspace.tsx"
  - "apps/web/src/features/settings/rox-account/__tests__/rox-account.test.tsx"
  - "apps/web/src/lib/i18n/locales/en/rox-account.ts"
  - "apps/web/src/lib/i18n/locales/ru/rox-account.ts"
  - "apps/web/src/lib/i18n/locales/translated-from.json"
severity: user-facing
source: written
---

# fix(auth): bill the seat of a team joined from the account page

[#362](https://github.com/rox-one/rox/pull/362)

## Symptom

A person who joined a team by pasting an invite link on the account page became
a member, but a paying team was never billed for the seat. The member got no
roles from the team's plan, did not enter its shared channels, and teammates
were not told. The page kept showing the form, and a refused link, handle or
application showed nothing at all.

## Root cause

`join_team` in the account cabinet wrote the `team_user` row itself. Every other
join goes through the teams service, which takes the team's billing lock, bills
the seat, grants roles, adds channels and publishes the event. The page put the
new team into a cache for "no team" and left the team list alone, and its
handlers had no error branch.

## Fix

The cabinet still checks a v2 link and takes one use of it, then hands the join
to the teams service through the new `join_team_by_verified_link`. Legacy links
go to `join_team_by_invite_link`. The use is given back when nobody joined. The
join runs in its own task, so closing the page cannot stop it halfway. The page
refreshes the team list after each attempt and says why a request was refused.
It hides the invite link and the applications from members who may not see them.

## How it was found

Code review of the account cabinet: the sibling handler that approves
applications checks billing, and this one did not.

## Prevention

The cabinet test now fails the seat's billing and checks that the link keeps its
use and that a join spends exactly one. The page test checks the message of a
refused link.

## Prior art

- [#119](https://github.com/id-2/0-macro/pull/119): a team created on the account
  page missed its shared channel, for the same reason: the page had its own copy
  of a path the teams service already has.
