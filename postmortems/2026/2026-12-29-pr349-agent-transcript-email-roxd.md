---
pr: 349
title: "fix(agent,desktop): allow bot call transcript reads, bound retries, and isolate roxd"
date: 2026-12-29
area: "agent,desktop"
crates:
  - "call_core"
  - "agent_loop"
  - "agent_fold_core"
  - "agent_harness_outbound"
  - "web"
paths:
  - "apps/web/tauri/src-tauri/src/desktop/roxd.rs"
  - "crates/ai/folds/agent_fold/core/src/model/segment.rs"
  - "crates/ai/folds/agent_fold/core/src/model/segment/test.rs"
  - "crates/ai/primitives/agent_loop/src/hook.rs"
  - "crates/ai/primitives/agent_loop/src/test/test_hook.rs"
  - "crates/ai/sessions/agent_harness/outbound/src/channel_announcer.rs"
  - "crates/ai/sessions/agent_harness/outbound/src/channel_announcer/test.rs"
  - "crates/comms/call/core/src/service.rs"
  - "crates/comms/call/core/src/service/test.rs"
severity: user-facing
source: written
---

# fix(agent,desktop): allow bot call transcript reads, bound retries, and isolate roxd

[#349](https://github.com/rox-one/rox/pull/349).

## Symptom

1. An agent asked for a call's transcript in a direct-message channel failed with an authorization error instead of returning the transcript.
2. An email-analysis agent run posted repeated near-duplicate truncated replies in a channel before terminating with the failure notice.
3. On machines with legacy daemon environment variables set, the desktop app could launch an external legacy daemon binary or forward legacy `MACROD_*` variables into the bundled `roxd` daemon.

## Root cause

1. `CallAccessLevelExtractor` accepts bot and internal receipts on `GET /call/record/{call_id}`, but `authorized_call_record` and `CallServiceImpl::get_call_record` in `crates/comms/call/core/src/service.rs` required `receipt.get_authenticated_user()`, which returns `Unauthorized` for every `EntityAccessAuth::Bot` and `EntityAccessAuth::Internal` receipt.
2. `StreamBridge::recover_invalid_tool_call` in `crates/ai/primitives/agent_loop/src/hook.rs` had no per-tool retry cap for catalog tools while `RIG_INVALID_TOOL_CALL_RETRIES` is `usize::MAX`, and `handle_invalid_tool_call` flushed `TextCallGuard::abandon()` text before retrying. In `crates/ai/folds/agent_fold/core/src/model/segment.rs`, open `ToolStatus::Pending` and dropped retry tool calls were treated as `SegmentKind::Activity`, sealing partial prose into committed channel messages across retries, and `channel_announcer::segments_body` appended `ERROR_FALLBACK` even when prose already ended with `TURN_FAILED_REPLY`.
3. `apps/web/tauri/src-tauri/src/desktop/roxd.rs` resolved `MACROD_PATH` ahead of the bundled `roxd` binary, forwarded `MACROD_*` variables from the login shell, and wrote its autostart opt-out marker to `macrod.json`.

## Fix

1. Added `call_record_viewer()` in `crates/comms/call/core/src/service.rs` to accept `Authenticated`, `Bot` (resolving viewer personalization from `acting_user_id()` when user-scoped), and `Internal` receipts while rejecting `Unauthenticated`.
2. Bounded catalog tool auto-loading to once per tool in `StreamBridge` before falling back to `MAX_UNKNOWN_TOOL_CALL_RETRIES`, discarded held text on invalid-tool retry, ignored open `Pending` and dropped retry tool calls during prose segment sealing in `agent_fold_core`, and suppressed duplicate `ERROR_FALLBACK` footers in `channel_announcer.rs`.
3. Ordered desktop binary lookup as `ROXD_PATH` -> bundled `roxd` -> `roxd` on `PATH` -> legacy `MACROD_PATH` only when `ROXD_ALLOW_LEGACY_MACROD` is explicitly truthy, stripped `MACROD_*` variables from forwarded login-shell env, and moved the autostart marker to `roxd.json` with read-only `macrod.json` fallback.

## How it was found

Reported in #302, #345, and desktop release notes, then traced by reading the call access extractor/service path, agent retry/segment-sealing pipeline, and desktop daemon launcher.

## Prevention

- Added unit tests in `crates/comms/call/core/src/service/test.rs` for user-scoped bot, team-scoped bot, internal, and unauthenticated call record reads.
- Added unit tests in `crates/ai/primitives/agent_loop/src/test/test_hook.rs`, `crates/ai/folds/agent_fold/core/src/model/segment/test.rs`, and `crates/ai/sessions/agent_harness/outbound/src/channel_announcer/test.rs` covering bounded catalog retries, held-text discard, pending/dropped retry segment handling, and error footer deduplication.
- Added unit tests in `apps/web/tauri/src-tauri/src/desktop/roxd.rs` covering binary resolution precedence, `MACROD_*` env filtering, and `roxd.json` autostart marker precedence.

## Prior art

- [PR 253, keep RoxD off settings files that are not Rox's](2026-12-28-pr253-keep-roxd-off-settings-files-that-are-not-roxs.md): isolated RoxD config files from the shared legacy directory.
- [PR 99, install and update roxd from Rox releases](2026-12-27-pr99-install-and-update-roxd-from-rox-releases.md): moved RoxD install and update paths away from legacy names.
- [PR 723, withhold call and channel previews the caller may not view](2026-12-10-pr723-withhold-call-and-channel-previews-the-caller-may-not-view.md): aligned call preview and record authorization checks.
