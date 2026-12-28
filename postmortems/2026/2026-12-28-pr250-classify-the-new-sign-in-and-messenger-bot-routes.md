---
pr: 250
title: "fix(agents): classify the new sign-in and messenger bot routes"
date: 2026-12-28
area: "agents"
crates:
  - "account_manager_scope"
  - "ai_toolset"
  - "agent_attribution"
  - "agent_harness_service"
paths:
  - "crates/types/models/account_manager_scope/src/catalog.rs"
  - "crates/ai/primitives/ai_toolset/src/action_policy/operations.rs"
  - "crates/types/models/agent_attribution/src/scope.rs"
  - "services/agent_harness_service/src/code_mode/test.rs"
severity: internal
source: written
---

# fix(agents): classify the new sign-in and messenger bot routes

[#250](https://github.com/rox-one/rox/pull/250).

## Symptom

Four `agent_harness_service` tests failed on `main`: SDK operations without an
account manager scope or a type of action, a write that looks like a send and
was not reviewed, and an SDK host under a prefix the session scope didn't know.

## Root cause

Pull requests added sign-in, messenger bot and settings routes, and moved the
SDK's static file host to `/static-file`, without updating the lists these
tests hold to the SDK. Each author ran the tests of the crates they changed,
not those of `agent_harness_service`. Nothing was opened to agents: a route
missing from a list is refused to managers and asked about for bots.

## Fix

- Every new route is `NEVER` for account managers.
- The new writes are owner-only actions. The messenger bot routes already
  refuse every program.
- `/static-file` is a known service prefix, so a scope matches the same paths
  through the gateway as at the service.
- Marking the daily brief as shown is reviewed: it reaches nobody else.

## How it was found

A full run of the `agent_harness_service` tests before a release.

## Prevention

The four tests already catch it; they had not run. Run
`just rust-test -p agent_harness_service` after any change to the SDK's specs.

## Prior art

None found in `postmortems/`.
