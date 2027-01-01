---
pr: NNN
title: "fix(billing): price Sonnet 5.5 cache reads at the published rate"
date: 2027-01-01
area: "billing"
crates:
  - "rox_db_client"
  - "ai_usage_outbound"
paths:
  - "crates/rox_db/rox_db_client/migrations/20270101191202_correct_sonnet_5_5_cache_read_price.sql"
  - "crates/billing/ai_usage/outbound/src/pg_usage_repo/test.rs"
severity: user-facing
source: written
---

# fix(billing): price Sonnet 5.5 cache reads at the published rate

[#NNN](https://github.com/rox-one/rox/pull/NNN).

## Symptom

`ai_pricing` held $0.20 per million cached input tokens for
`claude-sonnet-5-5`. The provider lists $0.10, so every cached token of that
model was recorded at twice its cost, and counted against the allowance and
credits at that price.

## Root cause

`20261005221204_ai_prompt_cache_pricing.sql` seeded the cache rates of many
models at once and gave Sonnet 5.5 the usual 0.1x of its input price. Cache
reads of this model are 0.05x. No test compared the seeded rates with the
published ones.

## Fix

A new migration sets the rate to $0.10 where the row still holds the seeded
prices. A price set at runtime stays. Recorded `ai_usage` rows, and the
allowance read from them, keep the old price until the next `set_pricing` of
this model recomputes its history; whether to do so is a separate decision. The
work-cost report prices stored token counts at today's rates, so it shows past
Sonnet 5.5 sessions at $0.10 at once.

## How it was found

Work on another feature compared the seed with the provider's price page. All
other Claude rows still listed on that page were then compared with it and
agree.

## Prevention

`claude_models_are_priced_at_the_published_rates` spells out the four rates of
each Claude model still on the price page, so a copied ratio no longer passes
unnoticed.

## Prior art

- `20261006165207_seed_claude_opus_5_5_pricing.sql` noted one day later that
  Opus 5.5 reads are 0.05x input "not the usual 0.1x", and the row next to it
  was not rechecked.
- No earlier postmortem covers a wrong seeded price.
