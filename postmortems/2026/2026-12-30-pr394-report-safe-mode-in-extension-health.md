---
pr: 394
title: "fix(extensions): report safe mode in extension health and expire each temporary enable on its own"
date: 2026-12-30
area: extensions
crates:
  - extensions
paths:
  - ".github/workflows/linear-release.yml"
  - "apps/web/src/lib/service-clients/service-cognition/generated/tools/types.ts"
  - "crates/extensions/extensions/src/compose/agent.rs"
  - "crates/extensions/extensions/src/compose/http.rs"
  - "crates/extensions/extensions/src/compose/test/agent_safe_mode.rs"
  - "crates/extensions/extensions/src/domain/dependencies.rs"
  - "crates/extensions/extensions/src/domain/service/temporary.rs"
  - "crates/extensions/extensions/src/domain/service/test.rs"
  - "crates/extensions/extensions/src/inbound/agent_tools/ports.rs"
  - "crates/extensions/extensions/src/inbound/http/model.rs"
severity: internal
source: written
---

# fix(extensions): report safe mode in extension health and expire each temporary enable on its own

[#394](https://github.com/rox-one/rox/pull/394)

## Symptom

With safe mode on, no package runs, but the agent's health tool and the
diagnostics on the settings page still said `active` for each enabled package.
An agent that looks for the reason a tool is gone was told that nothing is wrong.

When turning back one expired temporary enable failed, every one after it in the
batch stayed enabled until a later pass, and a row that fails each time would
keep all the later ones waiting. Readers already treat an expired row as off, so
no package ran longer than allowed; only the saved flag was wrong.

## Root cause

Safe mode leaves the `enabled` flag of an install as it is, so every reader has
to ask for safe mode itself. The function that names the activation state took
only the flag and the dependencies. The expiry loop returned the first error of
a row, although each row has its own transaction.

## Fix

The activation state takes safe mode as an argument and answers `safe_mode`,
after `failed` and `disabled` and before `waiting_dependency`. Both health
readers pass it. The expiry loop logs a failed row with its install id, goes on,
and leaves the row due for the next pass.

## How it was found

Code review of the merged extension changes. Not seen in use.

## Prevention

The state function cannot be called without saying whether safe mode is on. The
Postgres test of safe mode compares both health readers before, during and after
it, and a service test loses the commit of the first of two expiries.

Known limits: a pass still takes the 100 oldest due rows, so 100 rows that fail
each time would hold back the rest. A stored row that cannot be read still fails
the whole pass.

## Prior art

- [#243](https://github.com/rox-one/rox/pull/243): safe mode keeps the enabled
  flags, so each reader has to ask for it.
- 7ecef048d3: settling requests handles each item on its own for the same reason.
