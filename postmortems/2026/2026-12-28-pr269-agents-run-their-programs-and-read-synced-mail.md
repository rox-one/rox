---
pr: 269
title: "fix(agents): run the agent's programs and read the mail Rox already syncs"
date: 2026-12-28
area: "agents"
crates:
  - "agent_code_mode_core"
  - "agent_code_mode_inbound"
  - "agent_harness_service"
  - "agent_inmem_inbound"
  - "agent_loop"
  - "agent_prompts"
  - "agent_tools"
  - "integrations_core"
  - "integrations_inbound"
  - "sdk"
  - "web"
paths:
  - "Cargo.lock"
  - "apps/web/scripts/generate-dcs-tools.ts"
  - "apps/web/src/lib/service-clients/service-agent-harness/generated/schemas/builtInApp.ts"
  - "apps/web/src/lib/service-clients/service-agent-harness/generated/schemas/discoverConnectorsResponse.ts"
  - "apps/web/src/lib/service-clients/service-agent-harness/generated/schemas/index.ts"
  - "apps/web/src/lib/service-clients/service-agent-harness/generated/schemas/proxyCountry.ts"
  - "apps/web/src/lib/service-clients/service-agent-harness/openapi.json"
  - "apps/web/src/lib/service-clients/service-cognition/generated/tools/schemas.ts"
  - "apps/web/src/lib/service-clients/service-cognition/generated/tools/types.ts"
  - "apps/web/src/lib/service-clients/service-cognition/native-actor-deserialization.test.ts"
  - "crates/ai/code_mode/agent_code_mode/AGENTS.md"
  - "crates/ai/code_mode/agent_code_mode/core/src/models.rs"
  - "crates/ai/code_mode/agent_code_mode/core/src/service.rs"
  - "crates/ai/code_mode/agent_code_mode/core/src/service/test.rs"
  - "crates/ai/code_mode/agent_code_mode/core/src/user.rs"
  - "crates/ai/code_mode/agent_code_mode/core/src/user/test.rs"
  - "crates/ai/code_mode/agent_code_mode/inbound/src/axum_router.rs"
  - "crates/ai/code_mode/agent_code_mode/inbound/src/teammate_router.rs"
  - "crates/ai/code_mode/agent_code_mode/inbound/src/toolset.rs"
  - "crates/ai/code_mode/agent_code_mode/inbound/src/toolset/lenient.rs"
  - "crates/ai/code_mode/agent_code_mode/inbound/src/toolset/permissions.rs"
  - "crates/ai/code_mode/agent_code_mode/inbound/src/toolset/session/execute_code.md"
  - "crates/ai/code_mode/agent_code_mode/inbound/src/toolset/test.rs"
  - "crates/ai/primitives/agent_loop/src/test/test_tool_result_limit.rs"
  - "crates/ai/primitives/agent_loop/src/tool_result_limit.rs"
  - "crates/ai/primitives/agent_tools/src/search_tools.rs"
  - "crates/ai/primitives/agent_tools/src/search_tools/test.rs"
  - "crates/ai/sessions/agent_inmem/inbound/Cargo.toml"
  - "crates/ai/sessions/agent_inmem/inbound/src/rig_engine.rs"
  - "crates/ai/sessions/agent_inmem/inbound/src/rig_engine/test/code_tools.rs"
  - "crates/ai/sessions/agent_inmem/inbound/src/rig_engine/test/flag_off.rs"
  - "crates/ai/sessions/agent_inmem/inbound/src/rig_engine/test/flag_off_typescript.json"
  - "crates/ai/sessions/agent_inmem/inbound/src/rig_engine/turn_code_tools.rs"
  - "crates/ai/sessions/agent_inmem/inbound/src/rig_engine/turn_code_tools/test.rs"
  - "crates/ai/sessions/agent_inmem/inbound/src/rig_engine/unseen.rs"
  - "crates/ai/sessions/agent_prompts/src/agent_session.rs"
  - "crates/integrations/integrations/core/AGENTS.md"
  - "crates/integrations/integrations/core/src/built_in.rs"
  - "crates/integrations/integrations/core/src/built_in/test.rs"
  - "crates/integrations/integrations/core/src/discovery.rs"
  - "crates/integrations/integrations/core/src/lib.rs"
  - "crates/integrations/integrations/core/src/tools.rs"
  - "crates/integrations/integrations/inbound/src/toolset.rs"
  - "crates/integrations/integrations/inbound/src/toolset/test.rs"
  - "packages/sdk/generated/agent-harness/index.ts"
  - "packages/sdk/generated/agent-harness/types.gen.ts"
  - "packages/sdk/specs/agent-harness.json"
  - "packages/sdk/src/entities/calendar/namespace.ts"
  - "packages/sdk/src/entities/connected-apps/connected-app.ts"
  - "packages/sdk/src/entities/connected-apps/connector.ts"
  - "packages/sdk/src/entities/connected-apps/namespace.ts"
  - "packages/sdk/src/entities/email/namespace.ts"
  - "packages/sdk/src/macro.ts"
  - "packages/sdk/tests/connected-apps.test.ts"
  - "services/agent_harness_service/src/bot_turn_context.rs"
  - "services/agent_harness_service/src/bot_turn_context/test.rs"
  - "services/agent_harness_service/src/internal_mcp/test/flag_off_typescript.json"
  - "services/agent_harness_service/src/internal_mcp/test/permissions.rs"
  - "services/agent_harness_service/src/public_mcp/tool_service/test/code_mode/permissions.rs"
severity: user-facing
source: written
---

# fix(agents): run the agent's programs and read the mail Rox already syncs

[#269](https://github.com/rox-one/rox/pull/269).

## Symptom

With a mailbox connected and its mail visible in the app, an agent asked for the
latest emails answered that it had no access to email. Every other section could
fail the same way, because the agent reaches all of them through `ExecuteCode`.

## Root cause

- `ExecuteCode` offered `source` as an optional, nullable argument next to
  `revise`. Some models sent `source: null` and no revision, so no program ran,
  and the refusal did not say what was missing.
- The model copies `turn_id` from its prompt. A wrong copy was refused with
  "not authorized for this session", which reads as missing access.
- `DiscoverConnectors` knew only the external app catalog, so looking Gmail up
  answered "not connected" about mail Rox syncs itself. The SDK guidance named
  Gmail as an external app too.
- `ReadToolResult` with an invented call ID said "no cut result", without saying
  that the earlier results were whole.
- A slow connected-apps service cost a personal bot the mailboxes already read.

## Fix

- The session tool's schema lists `source` as a required string without a
  default. Placeholders (null, blank, zero, an all-zero ID) read as absent.
- The in-process agent sends the turn it is answering. A call that carries its
  own `execution_id` keeps the turn it names, so a write guarded against running
  twice is still refused in a later turn. A wrong turn has its own error.
- `source` sent with `revise` runs only when the revision names no execution of
  the caller; otherwise the call is refused with what to send.
- Discovery names the apps Rox serves itself, says where to read them and never
  offers to connect them. The prompt and the SDK guidance say the same.
- A bot keeps its mailboxes when its connected apps fail or take over 2 seconds.

## How it was found

A user report, then the refused calls saved with the agent's sessions, grouped by
tool, arguments and error.

## Prevention

- `session_execute_code_takes_a_source_or_a_revision` checks the advertised
  schema; `execute_code_reads_placeholder_arguments_as_absent` the arguments.
- `execute_code_is_sent_with_the_turn_the_model_is_answering`.
- `an_app_rox_serves_itself_is_answered_without_a_catalog` and
  `a_broad_search_says_where_to_read_the_apps_rox_serves`.
- `slow_or_failed_apps_do_not_cost_the_turn_its_mailboxes`.

An argument a call cannot do without must not be advertised as optional.

## Prior art

- [#1197](https://github.com/macro-inc/macro-internal/pull/1197): accepted other spellings of the code-mode arguments; a call with no program at all stayed refused.
- [#14284](https://github.com/macro-inc/macro/pull/14284): `turn_id` was dropped on the way to machine sessions; a wrongly copied one was not covered.
- [#12334](https://github.com/macro-inc/macro/pull/12334): `acting_as` got a plain role enum, because models follow the shape the schema shows.
