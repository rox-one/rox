---
pr: 441
title: "fix(routines): hold free runs to their free AI"
date: 2026-12-31
area: "routines"
crates:
  - "ai_usage_core"
  - "ai_usage_outbound"
  - "agent_loop"
paths:
  - "crates/billing/ai_usage/core/src/counting.rs"
  - "crates/billing/ai_usage/outbound/src/pg_usage_repo.rs"
  - "crates/ai/primitives/agent_loop/src/model/call_usage.rs"
  - "crates/ai/primitives/agent_loop/src/model/router.rs"
severity: internal
source: written
---

# fix(routines): hold free runs to their free AI

[#441](https://github.com/rox-one/rox/pull/441).

## Symptom

A free routine run may use $1 of AI. With usage enforcement off, or with a model
that has no price, a run's spend stayed at zero and nothing ever stopped it.
With both in place, a run whose first model call cost $2.02 was stopped only at
$4.04.

## Root cause

[#255](https://github.com/rox-one/rox/pull/255) added a call to the run's spend
only when the call counted toward the owner's allowance, which it never does
with `ENABLE_AI_USAGE_ENFORCEMENT` off, its default. A call of a model with no
row in `ai_pricing` added nothing, and the model of the free plan has none.

The agent loop recorded a turn's usage once, as one total, when the turn ended.
A routine's agent step is one turn, however many model calls it makes, so the
check that runs every few seconds had nothing to see. A stopped turn has no
total, so what it had used was never recorded.

## Fix

- What a call takes from a run's free AI no longer depends on enforcement
  (`free_run_spend`): only on whether the feature is billable and whether an
  agent's own key paid.
- A call without a price weighs in at the published rates of Rox Cyber. They
  bound the run only; the call stays on record as unpriced and is charged to
  nobody.
- The agent loop records each model call as it ends, before its tools run. The
  total at the end adds only what no call told.

A run is still checked every five seconds and not before each call, so it can go
past the bound by the calls it makes in that time.

## How it was found

A stand with a scripted model ran the released programs with the settings in
turn on and off.

## Prevention

`pg_run_log/test/monthly.rs` spends a run's free AI with enforcement off and
with an unpriced model. `test_call_usage.rs` looks at the record from inside a
turn's tools.

## Prior art

- [#439](2026-12-31-pr439-start-free-routine-runs-without-a-payment-consent.md):
  let free runs start, and relied on this bound to stop them. Its tests recorded
  priced calls that count toward the allowance, so they passed.
