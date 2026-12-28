---
pr: 203
title: "fix(desktop): show the running app when it is started twice"
date: 2026-12-28
area: "desktop"
crates:
  - "apps/web"
paths:
  - "apps/web/tauri/src-tauri/src/lib.rs"
  - "apps/web/tauri/src-tauri/src/desktop.rs"
  - "apps/web/tauri/src-tauri/src/desktop/main_window.rs"
  - "apps/web/tauri/src-tauri/src/desktop/second_launch.rs"
  - "apps/web/tauri/src-tauri/src/desktop/second_launch/test.rs"
  - "apps/web/tauri/desktop-cef/AGENTS.md"
severity: internal
source: written
---

# fix(desktop): show the running app when it is started twice

[#203](https://github.com/rox-one/rox/pull/203).

## Symptom

Starting the macOS app's program file while the app was running ended in a
crash with code 101 (`WebviewRuntimeNotInstalled`). Opening the app through
Finder or the Dock worked, because macOS starts no second process there.

## Root cause

Chromium lets one process use a profile, so `cef::initialize` fails in a second
process. Tauri creates the runtime before it sets up plugins, and the
single-instance plugin, which passes a second launch on, never ran. Chromium
does tell the running process, whose runtime ignores a launch without a link.

Windows and Linux build on wry, which starts in a second process. The plugin
runs there as intended.

## Fix

When the runtime fails to start, the macOS app sends the running one the
plugin's own message and exits with code 0. The running app shows its window.
With no running app to answer, the start fails as before.

## How it was found

Starting the built app twice from a terminal.

## Prevention

`desktop/second_launch/test.rs` covers the socket's name, a whole message, and
a socket left by a crash. The runtime failure itself needs a Mac: start
`Rox.app/Contents/MacOS/app` twice after a build.

## Prior art

None for a second launch. `desktop/main_window.rs` already rebuilt a lost window
for launches that the plugin passed on.
