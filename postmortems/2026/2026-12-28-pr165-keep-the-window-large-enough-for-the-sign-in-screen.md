---
pr: 165
title: "fix(desktop): keep the window large enough for the sign-in screen"
date: 2026-12-28
area: "desktop"
crates:
  - "src-tauri"
paths:
  - "apps/web/tauri/desktop-cef/tauri.conf.json"
  - "apps/web/tauri/src-tauri/README.md"
  - "apps/web/tauri/src-tauri/src/desktop/main_window.rs"
  - "apps/web/tauri/src-tauri/src/window_state.rs"
  - "apps/web/tauri/src-tauri/src/window_state/test.rs"
  - "apps/web/tauri/src-tauri/tauri.conf.json"
  - "apps/web/tauri/src-tauri/tauri.macos.conf.json"
  - "apps/web/tauri/src-tauri/tauri.windows.conf.json"
severity: user-facing
source: written
---

# fix(desktop): keep the window large enough for the sign-in screen

[#165](https://github.com/rox-one/rox/pull/165).

## Symptom

The desktop app opened in a window 313 points tall. The logo and heading of
the sign-in screen were cut off, and every launch looked the same.

## Root cause

The window had no minimum size, and the window state plugin restores whatever
size it saved. A minimum in the config is not enough on macOS: AppKit applies
`contentMinSize` to resizing by hand, not to `setContentSize`, which is how
the saved size is restored.

## Fix

Every desktop config sets `minWidth` and `minHeight`. After a startup window is
built, one restored below that minimum grows to it and is centered.

## How it was found

Checking a macOS build whose saved window was very short. A small AppKit
program confirmed that `setContentSize` ignores the minimum.

## Prevention

Unit tests cover the size calculation. The README asks to keep the minimum
equal in every desktop config, since a platform config replaces the whole
`windows` list.

## Prior art

None found.
