---
pr: 314
title: "fix(bots): withdraw unused approvals on pause and show waiting state in bot DMs"
date: 2026-12-28
area: "bots"
crates:
  - "bots_core"
  - "bots_outbound"
  - "document_storage_service"
  - "web"
paths:
  - "crates/ai/cloud_agents/bots/core/src/lifecycle.rs"
  - "crates/ai/cloud_agents/bots/core/src/lifecycle/service.rs"
  - "crates/ai/cloud_agents/bots/core/src/action_modes.rs"
  - "crates/ai/cloud_agents/bots/outbound/src/action_modes/store.rs"
  - "services/document_storage_service/src/bot_changes.rs"
  - "apps/web/src/features/agent-activity/agent-typing.tsx"
  - "apps/web/src/features/agent-activity/components/typing-row.tsx"
  - "apps/web/src/features/agent-activity/core/live-reply.ts"
severity: user-facing
source: written
---

# fix(bots): withdraw unused approvals on pause and show waiting state in bot DMs

[#314](https://github.com/rox-one/rox/pull/314).

## Symptom

1. Pausing a personal bot stopped its running turns and routines, but any unused `approved` or `pending` rows in `bot_action_requests` stayed valid until they expired, allowing an action approved before the pause to run without asking again after resuming.
2. While a personal bot's turn was held waiting for owner approval on an `ask_first` action, its direct message showed only "Working" with no indication that it was waiting for its owner and no link to review the request.

## Root cause

1. `ActionModesRepo::cancel_open` and `BotActionModes::cancel_open_requests` already existed to cancel both `pending` and unused `approved` rows in `bot_action_requests`, but `BotLifecycleService::pause` and `BotLifecycleService::clean_up` had no port wired to invoke it.
2. `AgentTypingEntry` in `apps/web/src/features/agent-activity/agent-typing.tsx` filtered out `kind === 'tool_approval'` from `pendingInteractions` under the assumption that DM turns were never held for approval, leaving the row on its generic working/running step with no navigation action.

## Fix

1. Added the `BotActionApprovals` port to `bots_core::lifecycle`, implemented it for `BotActionModes` and `PgActionModes`, called it from `BotLifecycleService::pause` and `BotLifecycleService::clean_up`, and wired `PgActionModes` in `document_storage_service::bot_changes::compose`.
2. Added `pendingToolApprovals` and `waitingApprovalRow` in `apps/web/src/features/agent-activity/core/live-reply.ts`, updated `AgentTypingEntry` and `TypingRow` to show the waiting-for-owner status (`Waiting for your approval` / `Waiting for <owner> to approve`) and a `Review request` action button opening the agent session in a split (with localized `en`/`ru` strings).

## How it was found

Reported as the two remaining items of issue #110 after PR #133 wired answering a bot's request from its profile to wake the held turn.

## Prevention

Added unit tests in `bots_core` covering approval cancellation on pause (owner pause, self-pause, and retryable cancellation errors) and web unit tests in `live-reply.test.ts` and `agent-typing.test.tsx` covering owner/viewer waiting copy and opening the held request from a bot DM.

## Prior art

- [#133](https://github.com/rox-one/rox/pull/133) `postmortems/2026/2026-12-28-pr133-pass-an-answer-to-a-bots-request-on-to-its-waiting-turn.md`: settled both `bot_action_requests` and `agent_session_tool_approval` from either surface and noted pausing a bot and the DM waiting indicator as the two remaining parts of #110.
