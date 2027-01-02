---
pr: 488
title: "fix(bots): keep living profile facts out of what bots write"
date: 2027-01-02
area: "bots"
crates:
  - "agent_harness_service"
  - "web"
paths:
  - "services/agent_harness_service/src/scheduling/initiative/request.rs"
  - "apps/web/src/features/bot-profile/chat/question-card.tsx"
  - "apps/web/src/features/living-profile/views/shared/sources-section.tsx"
  - "apps/web/src/lib/i18n/locales/en/living-profile.ts"
severity: user-facing
source: written
---

# fix(bots): keep living profile facts out of what bots write

[#488](https://github.com/rox-one/rox/pull/488).

## Symptom

None seen: found before the first release of living profiles. A bot's proposal
could repeat a fact of its owner's living profile, and that text was sent again
in every ordinary conversation with the bot. The page said that no assistant
uses the profile.

## Root cause

A look on a bot's own initiative goes straight to a provider that may not train
on requests. Both of its requests were given the facts, also the one that writes
the proposal. `bot_turn_context.rs` adds the last proposal to every ordinary
turn, and those go through the gateway, whose providers may train on requests.
The private route was checked for the look itself and not for what it leaves
behind.

## Fix

Only the request that chooses items gets the facts, and it answers with numbers.
The one that writes gets the names of missing topics and no facts. The page says
which bots use the profile, why, and where to turn that off. A question stays in
the chat, where an ordinary turn may read it; its card says so, and that an
answer given there is kept in the profile only.

## How it was found

Code reading after the merge.

## Prevention

`no_fact_or_answer_reaches_an_ordinary_turn` in
`scheduling/initiative/profile/test.rs` reads what an ordinary turn is told, and
`what_writes_is_told_no_fact_about_its_owner` what the writer is told. Both fail
when the facts are put back. The rule is in `docs/architecture/personal-bots.md`.

## Prior art

None found in `postmortems/`.
