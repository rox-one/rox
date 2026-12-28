---
pr: 243
title: "fix(extensions): safe mode also takes extension skills and instructions from the agent"
date: 2026-12-28
area: extensions
crates:
  - "extensions"
paths:
  - "crates/extensions/extensions/src/compose/agent.rs"
  - "crates/extensions/extensions/src/domain/safe_mode.rs"
  - "crates/extensions/extensions/src/inbound/agent_tools/ports.rs"
severity: user-facing
source: written
---

[#243](https://github.com/rox-one/rox/pull/243)

## Symptom

With extension safe mode on, the agent lost the tools of every extension but
still got their other contributions. Their instructions stayed in the system
prompt and their skills stayed in the list the agent can read. A faulty
extension therefore kept steering the agent in the mode meant to rule it out.

## Root cause

`AgentManagement` builds the package part of an agent's turn in two methods.
`package_tools` asked whether safe mode is on. `package_agent_context` read the
same enabled installs and did not ask. Safe mode leaves the enabled flags as
they are, so a reader that looks only at the flags sees every package as running.
Both methods and safe mode came in one change (a81a61d47e), so the gap was there
from the start.

## Fix

- One helper, `in_safe_mode`, answers for package tools, agent context and
  surfaces. The context is empty while safe mode is on and comes back whole when
  it is turned off. When the record cannot be read, the turn runs without
  package context, as it does for any other failure there.
- A test of temporary enabling compared a time with nanoseconds against the
  microseconds Postgres stores, and failed on machines with a finer clock. It
  now starts from microseconds.

## How it was found

By reading the merged changes that added safe mode. The new test on a real
Postgres database fails without the check.

## Prevention

- The test covers a skill, an instruction and an MCP server, in safe mode and
  after it.
- The safe mode module says that each new reader of enabled installs needs its
  own check.

## Prior art

- [#121](https://github.com/rox-one/rox/pull/121): a second route to the same
  data had no check of its own.
- [#33](https://github.com/rox-one/rox/pull/33): the runtime route lacked the
  check its management route had.
