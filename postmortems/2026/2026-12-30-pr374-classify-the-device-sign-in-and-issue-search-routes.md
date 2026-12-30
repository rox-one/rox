---
pr: 374
title: "fix(agents): classify the device sign-in and issue search routes"
date: 2026-12-30
area: "agents"
crates:
  - "account_manager_scope"
  - "ai_toolset"
  - "agent_attribution"
  - "agent_harness_service"
paths:
  - "crates/types/models/account_manager_scope/src/catalog.rs"
  - "crates/ai/primitives/ai_toolset/src/action_policy/operations.rs"
  - "crates/ai/primitives/ai_toolset/src/action_policy/test.rs"
  - "crates/types/models/agent_attribution/src/scope.rs"
  - "services/agent_harness_service/src/code_mode/test.rs"
severity: internal
source: written
---

# fix(agents): classify the device sign-in and issue search routes

[#374](https://github.com/rox-one/rox/pull/374).

## Symptom

Four `agent_harness_service` tests failed on `main`: eight
`/session/device/*` routes and `/github_issues/search` had no account manager
scope, the seven device writes had no type of action, the issue search was
refused as a read, and `askDeviceSignIn` was an unreviewed send.

## Root cause

The pull requests that added the routes updated the SDK's specs and not the
lists the tests hold to them. The authors ran the tests of the crates they
changed, not those of `agent_harness_service`. Nothing was opened: a missing
route is refused to managers and asked about for bots, and the device routes
refuse every program themselves.

## Fix

- All nine routes are `NEVER` for account managers.
- The seven device writes are owner-only actions, so a bot never offers one
  for approval. Letting a new device in hands it the whole account.
- The issue search sends one GitHub read, so it is a POST read.

## How it was found

Another branch's run of the `agent_harness_service` tests, repeated on `main`.

## Prevention

The four tests catch it, and this is the second time they had not run. Run
`just rust-test -p agent_harness_service -- code_mode` after any change to
`packages/sdk/specs`. The policy test now names approving a device.

## Prior art

[#250](https://github.com/rox-one/rox/pull/250): the same lists missed the
desktop, site and messenger bot routes.
