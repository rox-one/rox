---
pr: 494
title: "fix(agent_loop): ask a busy model provider again"
date: 2027-01-02
area: "agent_loop"
crates:
  - "agent_loop"
paths:
  - "crates/ai/primitives/agent_loop/src/model/metering_http.rs"
severity: user-facing
source: written
---

# fix(agent_loop): ask a busy model provider again

[#494](https://github.com/rox-one/rox/pull/494).

## Symptom

A routine run failed 3.7 seconds after it started. The model provider had
answered 503 and asked to retry shortly. The model never began, yet the run was
over and had taken one of the month's free runs.

## Root cause

Nothing sent the call again. The HTTP client below the metering never retries,
so that no execution goes unrecorded. The stream library above it does plan
reconnects, but its consumers stop reading at the first error, so they never
run. Only direct calls had an answer to a busy model: the next one.

## Fix

`MeteredHttpClient` sends the call again after 1 and then 3 seconds when the
provider answers 503 or 529. Each try is metered as an execution of its own.
Other failures are reported at once. Calls with funds held for them are sent
once, as a failed try keeps its hold.

## How it was found

A trial of a free routine run met a provider without capacity.

## Prevention

`metering_http/test/busy.rs`: a busy provider is asked again after a wait and
given up on after three tries; other failures and calls with held funds are sent
once. Each case covers plain and streamed calls.

## Prior art

- #291: give back a hold when the provider rate limits the call. It settles a
  refused call, and leaves sending it again to the caller.
- #349: bound the retries of invalid tool calls, which are a different budget.
