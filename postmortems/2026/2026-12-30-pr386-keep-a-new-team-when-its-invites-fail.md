---
pr: 386
title: "fix(onboarding): keep a new team when its invites fail"
date: 2026-12-30
area: onboarding
crates:
  - "web"
paths:
  - "apps/web/src/features/onboarding/context/onboarding-context.tsx"
  - "apps/web/src/features/onboarding/create-app-onboarding-context.ts"
  - "apps/web/src/features/onboarding/primitives/team-step.ts"
  - "apps/web/src/features/onboarding/tests/fake-onboarding-context.ts"
  - "apps/web/src/features/onboarding/views/onboarding-flow-view.test.tsx"
  - "apps/web/src/lib/i18n/locales/en/settings-team.ts"
  - "apps/web/src/lib/i18n/locales/ru/settings-team.ts"
  - "apps/web/src/lib/i18n/locales/translated-from.json"
  - "apps/web/src/lib/queries/team/team-crm-access.test.tsx"
  - "apps/web/src/lib/queries/team/teams.ts"
  - "apps/web/src/lib/service-clients/service-auth/client.test.ts"
  - "apps/web/src/lib/service-clients/service-auth/client.ts"
severity: user-facing
source: written
---

# Keep a new team when its invites fail

[#386](https://github.com/rox-one/rox/pull/386)

## Symptom

- Creating a team with invites said "Failed to create team" when only the
  invites failed, for example at the daily invite limit. The team existed.
  Sending the form again was refused, so the sign-up step could not go on.
- A team address that was already taken gave the same general message, with no
  hint that another address would work.

## Root cause

- `useCreateTeamWithInvitesMutation` creates the team and then sends the
  invites in one mutation. Any failed step rejected all of it, and the error
  path restored the cached team list from before the creation.
- A person can be on one team only, so the second creation answers 409.
- The client reduced both 409 answers of `POST /team` to `CONFLICT`.

## Fix

- Failed invites no longer fail the creation. The mutation returns the team
  with `invitesSent: false`, and the message says to send the invites again in
  team settings.
- The sign-up step moves on to the team and does not claim that invites went
  out.
- The client reports a taken address as `TEAM_HANDLE_TAKEN`, with its own
  message.

## How it was found

Code review of the change that added the team address to sign-up. Not
reproduced in a browser.

## Prevention

Tests cover failed invites in the mutation and in the sign-up step, and the two
409 answers in the client. The domain notice in the same mutation was already
handled this way: a step after the creation must not reject it.

## Prior art

- [#220](https://github.com/macro-inc/macro-internal/pull/220): a specific
  refusal was shown as a general failure when connecting an app.
- [#8811](https://github.com/macro-inc/macro/pull/8811): a failed domain notice
  does not fail the creation of a team.
