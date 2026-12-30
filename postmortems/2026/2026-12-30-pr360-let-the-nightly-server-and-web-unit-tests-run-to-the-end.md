---
pr: 360
title: "fix(ci): let the nightly server and web unit tests run to the end"
date: 2026-12-30
area: "ci"
crates:
  - "xtask_workflows"
  - "web"
paths:
  - ".github/workflows/web-app-tests.yml"
  - "apps/web/src/features/email-view/components/EmailEmptyState.connect.test.tsx"
  - "nix-support/node_modules-hashes.json"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/web_app_check_main.rs"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/web_app_tests/test.rs"
severity: ci
source: written
---

# fix(ci): let the nightly server and web unit tests run to the end

[#360](https://github.com/rox-one/rox/pull/360).

## Symptom

In `Main Tests`, every server shard stopped at "Build code-mode assets" and
every web unit shard ended with exit code 134, so neither gave a verdict.

## Root cause

- The Linux hash in `nix-support/node_modules-hashes.json` came from before the
  upstream merge changed `bun.lock`.
- Vitest's main process keeps every file's results and passing tests' console
  output. One third of the suite outgrew Node's default 4 GB heap. The pull
  request job already raised the heap and dropped that output; the main job did
  not.

## Fix

The hash both runs report, and one heap setting shared by both jobs, with
`--silent=passed-only`. A reconnect test that fell behind the app is updated.

## How it was found

The job logs, readable since #234: a hash mismatch with a `got:` line, and
"Reached heap limit". Shard 1 then finished locally with a 4 GB heap once
passing output was dropped. A machine whose Node defaults to an 8 GB heap never
shows the abort.

## Prevention

`test_shards_get_room_for_the_whole_suites_results` fails when the main job
loses either setting. Nothing yet stops a merge that changes `bun.lock` without
the hash while `PR CI` does not run.

## Prior art

- #234 (2026-12-28): kept the job logs that show both causes.
- #14310 (2026-12-06): added the changed-files job, where the heap was raised
  later.
