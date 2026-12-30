---
pr: 390
title: "fix(teams): copy a team invite link that opens"
date: 2026-12-30
area: "teams"
crates:
  - "web"
  - "teams_outbound"
  - "authentication_service"
paths:
  - ".sqlx/query-0ef2ba65257ea353835a2519d0b7a4880dc58299be0a40d4f880b188fd738739.json"
  - ".sqlx/query-3794194a1597c0681c64b0628605aa3e1cb28591b5130015b385b9d5fbe49abc.json"
  - "apps/web/src/features/settings/Team.tsx"
  - "apps/web/src/features/settings/TeamInviteLinkSection.tsx"
  - "apps/web/src/features/settings/rox-account/TeamWorkspace.tsx"
  - "apps/web/src/features/settings/rox-account/__tests__/rox-account.test.tsx"
  - "apps/web/src/lib/i18n/locales/en/rox-account.ts"
  - "apps/web/src/lib/i18n/locales/ru/rox-account.ts"
  - "apps/web/src/lib/i18n/locales/translated-from.json"
  - "crates/accounts/teams/outbound/src/team_repo/invite_link.rs"
  - "crates/accounts/teams/outbound/src/team_repo/test/invite_link.rs"
  - "crates/accounts/teams/outbound/tests/rox_teams_t08_t09.rs"
  - "services/authentication_service/src/api/account_cabinet.rs"
severity: user-facing
source: written
---

# fix(teams): copy a team invite link that opens

[#390](https://github.com/rox-one/rox/pull/390).

## Symptom

A team invite link copied in the app could lead nowhere. When the server knew
the team's public address, **Copy invite link** and the account team page gave
out `https://rox.one/@handle/join/<code>`; opening it did not end in joining
the team. Pasting the app's own `/app/team-invite?link=` address into the join
field of the account page was refused as an invalid invite.

## Root cause

Two kinds of link exist, each with its own secret. The app page resolves the
older token. The public address holds a newer code, which the server exchanges
for a short-lived intent, and nothing outside tests redeems that intent. The
settings still preferred the public address. Their fallback for a known handle
put the older token into that address, where it matches nothing.

The one test that redeems an intent against PostgreSQL was behind a crate
feature that no longer exists, so it was not compiled.

## Fix

- The app copies and shows only `/app/team-invite?link=<token>`, in settings,
  in the invite dialog and on the account team page.
- A team made with only the public address keeps it when it gets its first app
  link. Before, creating that link revoked the public code. A reset still
  replaces both.
- The join field reads the code from the app's address too.
- The switched-off test runs again.

## How it was found

A code review of merged pull requests.

## Prevention

A test copies the link on the account team page while the server also offers the
public address, and expects the app's page. Another covers the first app link
and the reset. Before the app gives out the public address again, opening it
has to end in joining the team.

Known limit: two people who create the first app link at the same moment still
replace the public code.

## Prior art

[#362](https://github.com/rox-one/rox/pull/362) separates the two kinds of link
on the account page's join.
[#375](https://github.com/rox-one/rox/pull/375) covers public addresses that
are absent without an error.
