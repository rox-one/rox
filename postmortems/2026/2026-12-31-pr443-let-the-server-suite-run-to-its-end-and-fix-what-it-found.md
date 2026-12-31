---
pr: 443
title: "fix(ci): let the server suite run to its end and fix what it found"
date: 2026-12-31
area: "ci"
crates:
  - "project_outbound"
  - "decode_jwt"
  - "soup_outbound"
  - "document_storage_service"
  - "authentication_service"
  - "email_service"
  - "agent_harness_service"
  - "crm_outbound"
  - "web"
paths:
  - ".config/nextest.toml"
  - "apps/web/src/features/block-spreadsheet/spreadsheet-mentions.test.tsx"
  - "apps/web/src/features/kb/context/KbContext.test.tsx"
  - "apps/web/src/features/kb/context/KbContext.tsx"
  - "apps/web/src/lib/graphql-cache/host/tauri-host.test.ts"
  - "apps/web/src/routes/BasePath.test.tsx"
  - "apps/web/tests/functional/pr-page-large.spec.ts"
  - "apps/web/tests/kb/kb_phase1.browser.e2e.ts"
  - "apps/web/tests/ui/database/column-filter.browser.e2e.ts"
  - "apps/web/tests/ui/onboarding/playwright.config.ts"
  - "crates/ai/cloud_agents/bots/inbound/src/channel_webhook_router/tests.rs"
  - "crates/ai/code_mode/agent_code_mode/core/src/documentation/test.rs"
  - "crates/ai/folds/agent_fold/cli/src/bin/fold_jsonl/outbound/test.rs"
  - "crates/ai/folds/agent_fold/cli/src/bin/fold_jsonl/test.rs"
  - "crates/ai/primitives/mcp_toolset/src/toolset/test.rs"
  - "crates/ai/sessions/agent_inmem/core/src/skill_routing/test.rs"
  - "crates/ai/sessions/agent_session/core/src/service/test/processing_pin.rs"
  - "crates/ai/teammates/team_agents/core/src/voice.rs"
  - "crates/ai/teammates/team_agents/core/src/voice/test.rs"
  - "crates/comms/contacts/outbound/src/repository/directory/test/plans.rs"
  - "crates/comms/whatsapp/whatsapp_linked/outbound/src/pg/test/chats.rs"
  - "crates/databases/crm/outbound/src/companies_repo/test/contact_update.rs"
  - "crates/databases/crm/outbound/src/companies_repo/test/email_privacy.rs"
  - "crates/databases/crm/outbound/src/companies_repo/test/email_privacy/interaction_parity.rs"
  - "crates/databases/crm/outbound/src/companies_repo/test/email_privacy/multi_inbox_races.rs"
  - "crates/databases/crm/outbound/src/thread_exclusions/test.rs"
  - "crates/databases/crm/outbound/src/unfurl_resolver.rs"
  - "crates/databases/crm/outbound/src/unfurl_resolver/test.rs"
  - "crates/databases/database_sql/database_sql_engine/src/catalog/schema/test.rs"
  - "crates/databases/properties_service/tests/properties_access/main.rs"
  - "crates/email/email/outbound/src/email_pg_repo/dynamic/filters/address_queries/test.rs"
  - "crates/email/email/outbound/src/email_pg_repo/dynamic/query/owned_scope/stream_plan.rs"
  - "crates/email/email/outbound/src/mailbox_pg/lifecycle/test.rs"
  - "crates/email/email_attachments/outbound/src/provider/upload/test.rs"
  - "crates/importers/import_tracker/outbound/src/connection/test.rs"
  - "crates/importers/import_tracker/outbound/src/lib.rs"
  - "crates/importers/import_tracker/outbound/src/task_management/test.rs"
  - "crates/office/word/core/src/lexical/test.rs"
  - "crates/passwords/passwords/inbound/src/router/test.rs"
  - "crates/passwords/passwords/outbound/src/postgres/import/test.rs"
  - "crates/platform/auth/decode_jwt/src/lib.rs"
  - "crates/platform/auth/rox_authorization/inbound/src/axum/test.rs"
  - "crates/platform/auth/secret_masking/src/test.rs"
  - "crates/platform/rox_entrypoint/src/trace_context.rs"
  - "crates/platform/rox_entrypoint/src/trace_context/test.rs"
  - "crates/projects/project/outbound/Cargo.toml"
  - "crates/projects/project/outbound/src/pg_initiative_repo/create.rs"
  - "crates/projects/project/outbound/src/pg_initiative_repo/share.rs"
  - "crates/rox_db/rox_db_migrator/src/test.rs"
  - "crates/rox_db/rox_db_migrator/src/test/integration_catalog.rs"
  - "crates/search/soup/soup/outbound/fixtures/notified_at.sql"
  - "crates/search/soup/soup/outbound/fixtures/notified_latest.sql"
  - "crates/search/soup/soup/outbound/fixtures/touched_by_me.sql"
  - "crates/search/soup/soup/outbound/fixtures/work_feed.sql"
  - "crates/search/soup/soup/outbound/src/pg_soup_repo/expanded/dynamic.rs"
  - "crates/search/soup/soup/outbound/src/pg_soup_repo/notified/test.rs"
  - "crates/search/soup/soup/outbound/src/pg_soup_repo/notified/test/explain.rs"
  - "crates/search/soup/soup/outbound/src/pg_soup_repo/touched/test.rs"
  - "crates/testing/backend_integration_tests/tests/crm/pipelines.rs"
  - "crates/testing/local_e2e/tests/owner_service_controls.rs"
  - "crates/testing/local_e2e_test_support/src/bin/generate_local_e2e_token/inbound/test.rs"
  - "crates/testing/local_e2e_test_support/tests/generate_local_e2e_token_cli.rs"
  - "services/agent_harness_service/src/anthropic_gateway.rs"
  - "services/agent_harness_service/src/scheduling.rs"
  - "services/authentication_service/src/api/oauth/passwordless_callback.rs"
  - "services/authentication_service/src/api/utils.rs"
  - "services/authentication_service/src/service/owner_admins/test.rs"
  - "services/authentication_service/src/service/owner_allocations.rs"
  - "services/authentication_service/src/service/owner_capacity.rs"
  - "services/authentication_service/src/service/owner_supply.rs"
  - "services/authentication_service/src/service/webauthn.rs"
  - "services/document_storage_service/src/api/office_integration_test.rs"
  - "services/document_storage_service/src/extensions_broker_calls.rs"
  - "services/document_storage_service/src/extensions_dispatcher.rs"
  - "services/document_storage_service/src/extensions_events_scheduler.rs"
  - "services/document_storage_service/src/extensions_host_calls.rs"
  - "services/document_storage_service/src/service/s3/delete.rs"
  - "services/email_service/src/api/email/inbound.rs"
  - "services/email_service/src/api/email/inbound/test_support.rs"
  - "services/email_service/src/outbound/imap_connection.rs"
  - "services/mcp_auth_proxy_service/src/domain/service/test.rs"
  - "tooling/scripts/claude-local-mcp.sh"
  - "tooling/teammates_admin/src/guest/agent/test.rs"
  - "tooling/xtask/crates/xtask_doppler_bins/src/test.rs"
severity: ci
source: written
---

# fix(ci): let the server suite run to its end and fix what it found

[#443](https://github.com/rox-one/rox/pull/443).

## Symptom

In the scheduled `Main Tests` of 31 December the server shards prepared their
database for the first time, then stopped at a compile error in
`email_service`, so no server test ran. Six web unit tests, three functional
tests and four browser tests failed as well.

## Root cause

The server suite had not run to its end for weeks, so breakage piled up behind
the first error of each night:

- `-Dwarnings` turns unused code into a compile error, and one target that does
  not build stops the whole workspace. Nine packages had such code; the
  `properties_access` test also exceeded the default type recursion limit,
  which `cargo check` does not report.
- Tests still expected the old brand name in tool names, file names, command
  flags and environment variables. `claude-local-mcp.sh` passed such an old
  flag too, so it could not issue a token.
- Tests expected a feature to be closed without a flag provider; it is open
  unless the provider says `false`.
- Two sharing tests connected two primary mailboxes of one person, which a
  unique index forbids, or expected guards that a later migration dropped.
- PostgreSQL 18 prints `Actual Rows` with decimals. One query plan test failed;
  three others read the value as an integer, got nothing, and counted zero
  rows, so they passed without checking anything.
- A chat history test used a fixed date, which left the 90 day window.
- One MCP test waited for a tool under its old name and never ended.
- Migration tests collided with a temporary function left on their connection,
  and three feed fixtures left out a mailbox column that a trigger, switched off
  in fixtures, normally fills.

Four failures were defects of the app:

- **Knowledge base.** Choosing another record while a file uploads was undone
  when the upload finished.
- **Sign-in service.** The brand rename turned the struct field into
  `rox_api_token`, and with it the query parameter it reads. Clients and every
  other service still use the name in `USER_TOKEN_QUERY_KEY`, so a token in the
  address was ignored.
- **Projects.** Turning on a public link was not written to the audit log. The
  test and the actor field came in with a merge, the write itself did not.
- **Lists filtered by "any date".** PostgreSQL 17 and later fold
  `value <@ tstzrange(NULL, NULL)` to true even for a missing value, so items
  without a date were listed.

## Fix

- The unused code is gone. Three functions the service should call but does not
  carry `#[expect(dead_code)]` with the reason.
- `KbContext` counts choices and keeps one made during an upload; the query
  parameter has its name back; the project update writes the audit record in its
  transaction; an unbounded date range asks for a date that is present.
- The outdated tests follow the product; plan tests read row counts as decimals.
- `[profile.ci]` ends a test after ten minutes, so a hung one is reported
  instead of holding the job.

## How it was found

By reading the logs of the scheduled run, then running the whole server suite
locally in parts, with the workflow's flags, its database script and
PostgreSQL 18.

## Prevention

`KbContext.test.tsx` covers the upload; the other three defects already had
tests, which nothing ran. The time limit names a hung test. A suite that stops
at its first compile error hides everything behind it: after repairing one, run
the rest before calling the suite repaired.

## Prior art

- [#396](2026-12-30-pr396-run-the-main-tests-on-the-apps-postgres-version-and-in-english.md): PostgreSQL 18 in CI and English tests, which let this run get this far.
- [#863](2026-12-11-pr863-compile-main-s-tests-after-the-account-manager-refusals.md): an unused import under `-Dwarnings` stopped the same suite.
- [#360](2026-12-30-pr360-let-the-nightly-server-and-web-unit-tests-run-to-the-end.md), [#370](2026-12-30-pr370-give-the-browser-tests-a-browser-fewer-than-the-runner-has-cpus.md), [#229](2026-12-28-pr229-run-the-browser-tests-in-english-and-fix-what-they-found.md): earlier repairs of the nightly run.
- [#383](2026-12-30-pr383-read-the-words-of-knowledge-base-files.md): the same knowledge base files.
