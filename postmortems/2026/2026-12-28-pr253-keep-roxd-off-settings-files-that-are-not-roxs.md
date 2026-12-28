---
pr: 253
title: "fix(roxd): keep RoxD off settings files that are not Rox's"
date: 2026-12-28
area: roxd
crates:
  - "roxd"
  - "docs"
  - "web"
paths:
  - "apps/docs/AI/bring-your-own.mdx"
  - "apps/docs/ru/AI/bring-your-own.mdx"
  - "apps/web/tauri/src-tauri/src/desktop/roxd.rs"
  - "crates/ai/roxd/AGENTS.md"
  - "crates/ai/roxd/cli/src/config.rs"
  - "crates/ai/roxd/cli/src/config/owner.rs"
  - "crates/ai/roxd/cli/src/main.rs"
  - "crates/ai/roxd/cli/src/mcp_server/lifecycle.rs"
  - "crates/ai/roxd/cli/src/profiles.rs"
  - "crates/ai/roxd/cli/src/service.rs"
  - "crates/ai/roxd/cli/src/tui/config_form.rs"
  - "docs/old-brand-allowlist.md"
  - "tooling/rox_rebrand/apply.py"
severity: user-facing
source: written
---

## Symptom

On a computer where Macro had been installed, the agent service of the desktop
app did not start: it stopped on the `[identity]` section of a settings file
Rox had never written. With a newer file of Macro it would have started, used
the credential in it, and connected to the servers named there.

## Root cause

RoxD kept the folder and file name of the program it grew out of,
`~/.macrod/macrod.toml`. The app starts the service whenever that file exists,
and the service read it, locked it, and on setup edited it, without asking
whose file it is.

## Fix

A settings file is checked before it is locked, served, or edited. One with an
address of Macro's is refused anywhere. In the shared folder a file also has to
show that it is Rox's: a Rox address, which the template carries in its
comments, or its own `api_url` and `storage_url`. `roxd inspect` reports no
config for a refused file, so the app does not start on it, and the app stops
restarting a service that says only the person can help. A file in the current
folder is moved into the shared one only when it shows it is Rox's.

## How it was found

By running a trial build of the desktop app on a computer with such a file, and
then by reading what the app starts on.

## Prevention

Tests in `config/owner/test.rs`, `service/test.rs` and `profiles/test.rs` run
the service, setup, and `inspect` against files Macro wrote before and after
5 November 2026, and compare the folder afterwards. A folder of its own for RoxD
follows separately. A renamed program must also stop using the old program's
folder, service name, and socket.

## Prior art

- [PR 99, install and update roxd from Rox releases](2026-12-27-pr99-install-and-update-roxd-from-rox-releases.md):
  the renamed program still used its former name in places a computer remembers.
