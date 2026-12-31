---
pr: 439
title: "fix(routines): start free runs without a payment consent"
date: 2026-12-31
area: "routines"
crates:
  - "scheduled_action_core"
  - "scheduled_action_outbound"
  - "ai_admission"
  - "ai_usage_outbound"
paths:
  - "crates/ai/routines/scheduled_action/core/src/sponsorship.rs"
  - "crates/ai/routines/scheduled_action/core/src/bot_limits/gate.rs"
  - "crates/ai/routines/scheduled_action/core/src/execution.rs"
  - "crates/ai/routines/scheduled_action/outbound/src/pg_sponsorship_repo.rs"
  - "crates/billing/ai_admission/src/routine.rs"
  - "crates/billing/ai_usage/outbound/src/pg_usage_repo.rs"
  - "apps/web/src/features/routines/components/routine-schedule-settings.tsx"
severity: user-facing
source: written
---

# fix(routines): start free runs without a payment consent

[#439](https://github.com/rox-one/rox/pull/439).

## Symptom

A new routine with an agent step was switched off as soon as it was saved, and
running it by hand answered 402 `missing_consent`. The month's count of free
runs stayed at zero, though every plan promises 10,000 runs with free AI.

## Root cause

[#239](https://github.com/rox-one/rox/pull/239) and
[#255](https://github.com/rox-one/rox/pull/255) made the AI of these runs free
in usage recording and in billing admission. The sponsorship gate, which is
older, asks whether the owner agreed to pay before a run begins and before each
paid step. It never learned that a run can cost its owner nothing, so it refused
the run before the free part was reached. Tests of the free runs began runs in
the run log, behind the gate.

## Fix

Where no consent covers a routine, the gate asks whether its AI is free. A run
may start, and may spend while it has free AI left. An agent that goes past the
run's free AI is stopped within seconds, the routine is switched off and its
owner is asked for the consent. What was in flight is not charged. Turning the
routine on again needs no consent. A confirmed consent works as before.

Trials, trigger conditions, agents that bill an account of their own and agent
sessions started by a routine's code are not free, and still need the consent.

## How it was found

A test account created a routine on a hosted stack and ran it by hand, as a
check of the released feature.

## Prevention

`execution/test/free_runs.rs` runs a routine without a consent through the
executor and the real gate, past the free runs, past the run's free AI and in
every case that is not free. A service test keeps such a routine on when it is
created, edited and switched on.

## Prior art

- [#161](2026-12-21-pr161-spend-on-routine-code-only-under-the-owners-consent.md):
  admission refuses a routine's paid calls without a consent. It stays the
  second check, and now takes the run and the kind of call.
- [#165](2026-12-21-pr165-ask-the-owner-for-consent-when-code-turns-out-to-spend.md):
  a refusal records the step as paid and pauses the routine. A free run is not
  refused, so nothing is paused until it needs more.
- [#99](2026-12-27-pr99-confirm-the-sponsorship-terms-shown.md): a consent
  covers the terms the owner saw. Unchanged.
