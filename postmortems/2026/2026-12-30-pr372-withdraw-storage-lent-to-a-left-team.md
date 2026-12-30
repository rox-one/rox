---
pr: 372
title: "fix(teams): take back storage lent to a team when its member leaves"
date: 2026-12-30
area: teams
crates:
  - authentication_service
  - teams_core
  - teams_outbound
  - rox_db_client
paths:
  - "crates/accounts/teams/core/src/model.rs"
  - "crates/accounts/teams/core/src/team_service/test.rs"
  - "crates/accounts/teams/outbound/Cargo.toml"
  - "crates/accounts/teams/outbound/src/team_repo.rs"
  - "crates/accounts/teams/outbound/src/team_repo/test.rs"
  - "crates/rox_db/rox_db_client/migrations/20261230032430_withdraw_storage_of_left_teams.sql"
  - "services/authentication_service/src/api/account_cabinet.rs"
severity: user-facing
source: written
---

# fix(teams): take back storage lent to a team when its member leaves

[#372](https://github.com/rox-one/rox/pull/372)

## Symptom

A person who had lent personal storage to a team and then left it, was removed
from it, or saw it deleted could not take the storage back: the account page
answered `not_team_member`. Lending to their next team was refused with
`already_funding_another_team`. The old team kept counting their storage.

## Root cause

`team_storage_contributions` allows one row per account and has no foreign key
to the team. The owner panel withdrew the row when it removed a member or
archived a team. The teams repository, which every other departure goes through,
did not know about the table. The request that lends storage also checked the
membership outside the transaction that wrote the row.

## Fix

Removing a member and undoing an accepted invite withdraw the contribution in
the same transaction, and deleting a team deletes its rows. Undoing a removal
lends the storage again, in a savepoint, and only if the membership came back.
Lending holds the team row `FOR KEY SHARE` from the membership check to the
commit, which every departure path conflicts with. A migration deletes the rows
of people who are no longer in the team.

## How it was found

Code review of the account storage page against the teams repository. Review of
the first version found the undone invite, the undo after joining another team,
and the overlap of lending with a departure.

## Prevention

The repository tests now lend storage before a removal, its undo, an undone
invite and a team deletion. The overlap has no concurrent test. The owner
panel's command that sets a member's contribution still does not check the
membership.

## Prior art

- [#362](https://github.com/rox-one/rox/pull/362): a second copy of a membership
  path skipped steps that the first one takes.
- [#1137](https://github.com/id-2/0-macro/pull/1137): cleanup in a team deletion
  must be safe to repeat.
- [#851](https://github.com/id-2/0-macro/pull/851): a departure keeps one lock
  order with the writers it meets.
