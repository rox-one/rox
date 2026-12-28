---
pr: 234
title: "fix(ci): keep the Nix teardown from killing hosted runners"
date: 2026-12-28
area: "ci"
crates:
  - "xtask_workflows"
paths:
  - ".github/actions/teardown-nix/action.yml"
  - "docs/development/android.md"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/build_desktop_on_tag.rs"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/build_desktop_on_tag/test.rs"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/composite/teardown_nix.rs"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/composite/teardown_nix.sh"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/composite/teardown_nix/test.rs"
severity: ci
source: written
---

# fix(ci): keep the Nix teardown from killing hosted runners

[#234](https://github.com/rox-one/rox/pull/234).

## Symptom

Nine jobs of a scheduled `Main Tests` run ended with "The hosted runner lost
communication with the server", 40 minutes or more after their last step, and
had no logs.

## Root cause

`Teardown Nix` runs `fuser -km /nix`, which ends every process on the file
system that holds `/nix`. On a Namespace machine that is a cache volume. On a
GitHub-hosted one `/nix` is a folder on the root disk, so it ended the runner.

## Fix

The teardown frees `/nix` only where it is a mount of its own.

## How it was found

Step times: the failed steps had ended normally and the jobs stopped in the
teardown. Listing with `fuser -m` on a plain folder named almost every process.

## Prevention

`a_nix_folder_on_the_root_disk_kills_no_process` runs the script with stand-in
commands and fails when it calls `fuser` without a mount.

## Prior art

- #139 (2026-12-21): moved `Main Tests` to GitHub-hosted runners and kept the
  teardown.
- `build_desktop_on_tag.rs` and `docs/development/android.md` already named this
  trap and left the teardown out of their own jobs.
