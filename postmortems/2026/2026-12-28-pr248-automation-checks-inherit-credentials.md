---
pr: 248
title: "fix(automation): keep the service credentials out of worker commands"
date: 2026-12-28
area: automation
crates: []
paths:
  - "tooling/rox-automation/rox_automation/worker.py"
  - "tooling/rox-automation/tests/test_worker.py"
severity: internal
source: written
---

# Keep the service credentials out of worker commands

[#248](https://github.com/rox-one/rox/pull/248)

## Symptom

The automation daemon ran every check command with its whole environment. The
single-turn worker takes those commands from a language model's reply, so a
reply could name a command that read or sent the daemon's GitHub, Linear and
Slack tokens and its webhook secrets. No such reply was seen.

## Root cause

`_run_verification_commands` called `subprocess.run` without `env`, which means
"inherit everything". The model is told to treat the task text as data, but its
`verify_commands` then ran as shell in the process that holds the credentials.
`_run_external_worker` copied `os.environ` and removed one unrelated name.

## Fix

- Checks get `PATH`, `HOME` and `LANG` only. This includes the operator's own
  test command, because it runs code the model wrote.
- The external agent command keeps the daemon's environment, since it needs its
  own settings, without the six credentials that only the daemon uses.

This ends the inheritance, not every way to the credentials. Both commands still
run as the daemon's user. A command written to look for them can read the
daemon's environment in `/proc/<pid>/environ` and any file that user can read.
Closing that needs another user or a container, which is a change to the host.

## How it was found

Code review of the merged automation pull requests.

## Prevention

Two tests start real commands with the credentials set and assert that none of
them arrives. For checks they also set a name the code doesn't know. Both fail
on the old code.

## Prior art

No earlier fix of this leak was found. The release command
(`review_queue.py`, `run_release_command`) and the frontend build
(`frontend_build.py`, from
[id-2/0-macro#62](https://github.com/id-2/0-macro/pull/62)) already start their
children from an allowlist; this change applies the same pattern to the worker.
