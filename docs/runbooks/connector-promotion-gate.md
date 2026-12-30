# Connector promotion gate (development / synthetic evidence)

Use this checklist for each proposed integration **before** exposing it to users. It supplements [Connector catalog](connector-catalog.md), which owns the catalog's data model and its operator routes. It is not a second catalog, a rollout flag, or an instruction to enable any production source. Record the evidence in the provider PR. Never put tokens, account identifiers, message contents, consent URLs with state, or actual credential values in that record.

## 1. Identify what is actually being connected

Record the stable Rox integration id, source id, source's own app id, connection/auth method, endpoints (`api`, `mcp`, named endpoints), minimum permissions, supported account types and explicit exclusions. A source may be built without being registered in an environment; a registered source may not list the app; an app listed by a source may have no serving row; a healthy serving row may still have an expired/revoked connection. These are different states.

For the catalog route:

- [Source contract](../../crates/integrations/integrations/core/src/source.rs) defines seven lifecycle methods and optional capabilities. [Service](../../crates/integrations/integrations/core/src/service.rs) is the common entry point; consumers must not access the source's store directly.
- [Composition](../../crates/integrations/integration_catalog/src/composition.rs) registers configured sources exactly once per process; [configuration](../../crates/integrations/integration_catalog/src/config.rs) and [store](../../crates/integrations/integration_catalog/src/store.rs) control what that process can see. Register no new credentials in a test environment without a separate approved enrollment.
- ROX Connect: prove the provider exists in the actual separate Connect registry (`apps/*/manifest/definition.toml`, id, enabled environment, named MCP endpoints) and that the source's provider list returns it. The [seed generator](../../crates/integrations/integration_catalog/tooling/catalog_seed.py) reads pinned git objects, not a local working tree. The [pinned enabled-provider fixture](../../crates/rox_db/rox_db_migrator/src/test/integration_catalog_connect_prod.txt) is historical seed evidence, **not** a live provider list.
- Composio: [source app discovery](../../crates/integrations/sources/source_composio/src/apps.rs) requires an enabled auth config for the toolkit; an enum/slug or a row in a mapping is not enough. Provider enrollment/terms and a test-specific auth config remain prerequisites.
- Native: [built-in integration definitions](../../crates/integrations/integrations/core/src/built_in.rs) and the existing native source are not a generic OAuth fallback. A third-party MCP endpoint, a custom server, and a first-party mail link are different security/consent boundaries.

One stable integration = one grant, regardless of how many endpoints it has. Do not invent extra connection rows for product aliases such as `google_drive`; use the parent integration and its named endpoints. Keep app catalog ids separate from vendor/toolkit/provider slugs.

### Baseline interpretation (not a live environment check)

The seed fixture at Connect revision `3cb38bf1dcf333d544bf15558841581320d15b96` includes `asana-mcp`, `clickup-mcp`, `monday-mcp`, `google` and `microsoft`. Microsoft subsequently became non-serving pending publisher verification. Figma is not in this pinned enabled-provider fixture. The catalog cutover retires Pipedream; old app metadata or a historic Pipedream connection is not a working alternative. Slack's current catalog route is Composio's `slackbot`, not a new Slack source. This is a starting point for verification, not proof of scope, entitlement, current provider availability, tenant approval or a successful connect.

For mail, use the native email path instead of adding a catalog row: [IMAP engine](../../crates/email/imap_engine/AGENTS.md), [provider hints](../../crates/email/imap_engine/catalog/providers.toml), [typed ports](../../crates/email/imap_engine/core/src/inbound_ports.rs). Mail.ru's pinned IMAP/SMTP defaults already exist; the Proton Mail entry explicitly steers to no supported connection. Gmail/Outlook account linking is separate from the Google/Microsoft workspace catalog apps. Endpoint discovery is not authorization, verification, synchronization or send support. Do not use a primary mailbox password or expose a local mail bridge publicly.

## 2. Source-specific synthetic lifecycle evidence

Use an isolated local test database and loopback-only fake provider endpoints. The production network, tenant, credentials and real mail/messages/files are outside this gate. For a new source or capability, test against the actual source adapter; an HTTP mock alone does not demonstrate a connected Rox user. For an existing source, extend the provider-specific fixtures/contracts only where the new provider differs, rather than copying all shared lifecycle tests.

| Required evidence | Existing implementation / tests to reuse |
| --- | --- |
| Redirect state/issuer binding, account ownership, replay rejected; no other caller may consume the grant flow | [ROX Connect source tests](../../crates/integrations/sources/source_rox_connect/src/source/test.rs): `a_redirect_is_refused_unless_it_checks_out`, `a_manager_or_the_public_callback_finishes_the_flow`; [service tests](../../crates/integrations/integrations/core/src/service/test.rs): `a_redirect_finishes_only_for_an_account_the_caller_may_finish_for` |
| Credential storage with owner-bound encryption, safe refresh/rotation, missing or revoked grant, no false connected status | [Grant repo](../../crates/integrations/sources/source_rox_connect/src/grants.rs), [grant tests](../../crates/integrations/sources/source_rox_connect/src/grants/test.rs) including `a_refresh_token_is_sealed_and_only_its_users`; [source tests](../../crates/integrations/sources/source_rox_connect/src/source/test.rs) including `a_connection_with_a_missing_grant_needs_reauthorizing`, `an_api_call_refused_as_needing_reauth_marks_the_grant` |
| Reconnect and extra scopes, same versus different external account, actual local disconnect and vendor revocation result | Same source tests: `a_reconnect_keeps_the_grant_id`, `connecting_again_over_a_working_grant_steps_it_up`, `reconnecting_as_another_account_deletes_nothing`, `removing_must_revoke_keeps_a_grant_the_connector_wont_delete` |
| Agent/API endpoint identity, list, consent, disable, remove, no cross-user grant or API fallback | [Shared real service over in-memory sources](../../crates/integrations/integration_catalog/src/fake/service_test.rs): `a_held_catalog_app_is_connected_with_mcp_and_api`, `an_unheld_app_has_no_api_connection`, `a_providers_endpoints_are_reached_through_its_one_connection`, `removing_everything_removes_each_connection_and_no_one_elses` |
| Audit/attribution, one record even on failure, no provider secret/body in the record | [Shared audit tests](../../crates/integrations/integration_catalog/src/fake/audit_test.rs): `one_api_call_is_one_record_of_who_served_it`, `a_failed_api_call_is_recorded_too`, `each_tool_call_through_a_toolset_is_one_record` |
| Mail: verify credentials against the intended provider, ownership and generation checks, pinned TLS/network policy, interrupted and ambiguous submission fenced | [IMAP verification](../../crates/email/imap_engine/core/src/service/verification/test.rs), [ownership](../../crates/email/imap_engine/core/src/service/test/ownership.rs), [interrupted send](../../crates/email/imap_engine/core/src/service/test/interrupted_send.rs), [network tests](../../crates/email/imap_engine/outbound/src/network/test.rs); inspect provider-specific discovery/steering |

For custom endpoints, protect against SSRF, unsafe redirects and credential forwarding. For externally visible write operations, exercise denial/approval or explicit user intent at the actual tool boundary; no test should send a real message, alter a real task, delete a real file or request a paid model. Scope/role checks must be verified for the intended user and tenant, not just for an administrator.

## 3. Catalog promotion is a separate review

Use the existing catalog write path; do not make a direct SQL update or alter a deployed migration. A candidate migration should use the existing history and constraints and provide rollback where appropriate. A proposed source move must keep every endpoint that the previous serving row provided, keep existing connections pinned to their original source, and refuse a missing source app. Check both row and source status; `deprecating` never receives new connections, `deprecated` must not dial, and `degraded` is an outage state, not a way to bypass a missing provider.

Use [catalog-admin tests](../../crates/integrations/integrations/core/src/catalog_admin/test.rs): `moving_an_app_off_its_api_is_refused`, `a_serving_row_its_source_does_not_list_is_refused`, `a_source_this_process_does_not_register_is_refused`, `two_serving_rows_of_one_integration_are_refused`, `a_change_raced_by_another_is_refused_as_changed`.

The [catalog store tests](../../crates/integrations/integration_catalog/src/store/test.rs) include `the_migrated_catalog_is_the_target_state` (explicit current migration/source/status allowlist), `every_app_the_repository_knows_has_its_row`, `a_source_this_process_does_not_register_is_left_out_of_the_read`. If adding a new migration or changing the set of serving apps, update the exact expected state deliberately; don't weaken the invariant to make a PR pass. [Migrator tests](../../crates/rox_db/rox_db_migrator/src/test/integration_catalog.rs) check historical cutovers, product folding, connection retention, and Microsoft not offered. Keep historic fixture expectations separate from the new desired state.

## 4. Local checks and evidence levels

Use the repo's normal dev shell and an explicitly isolated synthetic SQLx test database for database tests. Never let a dev/prod DSN leak into a shell that runs these tests. No commands below change catalog state outside the local test database.

```sh
just rust-test -p integrations_core
just rust-test -p integration_catalog
# Package name is still source_macro_connect, though its directory is source_rox_connect.
just rust-test -p source_macro_connect
just rust-test -p rox_db_migrator
# Only for changes in the native mail engine:
just rust-test -p 'imap_engine_*'
```

Source-specific tests should accompany changes to the corresponding adapter. The local test-only fakes exercise the real `Connectors` service but are not proof of vendor consent or production availability. Report alongside each command its commit, result, relevant fixture and any skipped cases. If the correct test environment is not available, mark the check **not run**, not passed.

[Existing connectors E2E suite](../../crates/testing/connectors_e2e/AGENTS.md) is not this offline gate. It calls dev services using provisioned accounts and can use agents and real vendor fixtures. It explicitly treats missing keys and fixtures as SKIP/pass, still has legacy Pipedream-specific coverage, and contains an ignored test that revokes real grants. A green run alone is not evidence that a new provider ran at all. Do not dispatch it, supply real credentials, re-enable old sources, revoke a grant or run real agent traffic as part of this gate. A separately approved, provider-specific dev smoke is needed later; document its exact test identity, outcomes, and cleanup, without secrets or payloads. Enabling production is a distinct operator decision.

### Review record template

Use one record per proposed stable integration in its provider PR (no new database/schema required).

- Integration id, source id/app id, declared endpoints, minimum auth permissions, supported account/tenant type:
- Registry/source listing evidence and revision (or native path; no credentials):
- Catalog migration/write-path evidence, previous/new serving source, endpoint parity, rollback:
- Synthetic lifecycle/ownership/refresh/denial/audit test names and results:
- Actual dev connect/read/status/reconnect/remove smoke: **not run** / **passed** / **failed** (reason; separately approved, disposable fixtures):
- Unsupported permissions/operations/account types, vendor verification and deployment prerequisites:
- Decision: **implemented locally** / **synthetically verified** / **dev verified** / **blocked** (specific evidence gap). Production availability is a separate observed state.

Do not mark an app ready merely because a logo, discovery hint, catalog row, vendor documentation, mapper, or test-fake fixture exists. Unknown or absent evidence is a blocker for promotion, not an instruction to use real user data.

## 5. Preparation handoff — 2026-12-29 (Moscow time)

These five PRs are independent review artifacts, not deployed integrations. A provider with an existing path should be verified before creating another app or changing the catalog. No vendor accounts, credentials or consent were exercised during preparation.

| Requested provider | Current preparation / review PR | Owner or operator action **only when pilot is approved** |
| --- | --- | --- |
| Figma | [#340](https://github.com/rox-one/rox/pull/340): bounded selected-file metadata REST transport; MCP client admission unresolved. | Choose MCP admission or a separate REST app. For REST, choose a test team/file and register minimal `file_metadata:read` OAuth after the exact callback/source exists. No extra write scopes. |
| Tana | [#340](https://github.com/rox-one/rox/pull/340): existing custom MCP flow with product-separated fixture. | Identify new Tana (`home.tana.inc`) versus Outliner (`app.tana.inc` hosted beta); use an isolated test account/space and authorize the appropriate MCP URL. Confirm Outliner plan entitlement; do not expose localhost. |
| Slack | [#342](https://github.com/rox-one/rox/pull/342): existing Composio `slackbot` and distinct archive import. | Approve the existing app/source in a test workspace only if policy requires it; verify identity and granted scopes, no new app unless necessary. |
| VK Teams | [#342](https://github.com/rox-one/rox/pull/342): existing gated messenger-bot adapter. | Confirm edition, public HTTPS Bot API origin, dedicated test-bot rights and one test chat. Operator verifies migrated test deployment/KMS, then enables pilot separately. |
| Mattermost | [#342](https://github.com/rox-one/rox/pull/342): new restricted bot/channel preflight; no enrollment, ingest or send yet. | Choose custom MCP (verify installed version/license/tenant policy) or dedicated ordinary bot. Confirm public HTTPS site URL, test team/channel, administrator-approved enrollment and minimal rights; no private-address bypass. |
| Microsoft Teams | [#342](https://github.com/rox-one/rox/pull/342): decision/permission gates, no new Teams adapter. | Choose delegated Graph user, installed test Teams app/bot, or notification-only Workflows webhook. Test-tenant owner/admin authorizes only the selected surface; Microsoft 365 file/mail scopes are not Teams consent. |
| VK Mail / Mail.ru | [#343](https://github.com/rox-one/rox/pull/343): passive recognition, no fake VK connection; separate Mail.ru IMAP/SMTP path already exists. | No VK mailbox credential request: official VK Mail currently does not support external mail clients. If the actual mailbox is Mail.ru, use the existing app-password pilot and an isolated eligible mailbox; do not equate VK ID or `vk.ru` with mailbox OAuth. |
| Proton Mail | [#343](https://github.com/rox-one/rox/pull/343): passive recognition including exact custom-domain MX. | No cloud inbox OAuth to request. Decide separately whether a supported local Bridge approach is worthwhile (loopback only; plan entitlement), or business SMTP send-only. No public Bridge exposure. |
| Google Workspace | [#343](https://github.com/rox-one/rox/pull/343): reuse native Gmail/Calendar and existing Google connector/Drive import. | Verify actual app registration/callback/scopes and existing configuration; isolated Workspace administrator/client consent and Google app verification where needed. Verify Gmail/Calendar/Drive separately. |
| Microsoft 365 | [#343](https://github.com/rox-one/rox/pull/343): native Outlook/Calendar distinct from disabled Microsoft Connect files. | Confirm correct Entra tenant/app + delegated consent for Outlook/Calendar. Separate actual Connect app owner must complete publisher verification and test least-privilege delegated OneDrive/Excel/SharePoint before restoring its serving row. |
| ClickUp | [#344](https://github.com/rox-one/rox/pull/344): existing REST importer, canonical MCP catalog baseline. | First inspect existing authorized MCP test connection; separate app registration by workspace admin only if direct REST needed; verify counted API grant. |
| Asana | [#344](https://github.com/rox-one/rox/pull/344): existing REST importer, canonical MCP catalog baseline. | First test existing MCP; if REST needed, dedicated developer app with restricted test workspace, exact read scopes and callback, refresh through shared connection lifecycle. |
| Monday.com | [#344](https://github.com/rox-one/rox/pull/344): dormant bounded board reader, no new serving grant. | Test existing MCP first. For separate API, approve OAuth 2.1 test app, S256 PKCE, selected board, minimum scopes and actual counted API-capable source. |
| Bitrix24 | [#344](https://github.com/rox-one/rox/pull/344): fixed bounded workgroup task request/page codec, no OAuth/network yet; existing chat adapter is separate. | Portal admin confirms cloud portal/REST entitlement, test installation and workgroup. Dedicated user-bound OAuth transport/member/origin validation must be implemented and reviewed before any live task read. |

Evidence at handoff: #340 and #342 have source-specific synthetic tests authored, Rust formatting checked, but tests were **not run** in the available environment. #343: 12/12 isolated actual Rust source tests and Biome pass, 3 full-app UI tests written and **not run**. #344: 9/9 exact-source isolated Rust tests and a narrow type-check against actual cached ROX port metadata, not a full monorepo build or live OAuth test. #341 is the documentation-only promotion gate. Neither catalog fixtures nor these narrow tests imply connected users or production availability. Normal full checks, code review, provider-specific synthetic lifecycle gates, and separate approved disposable-account smoke tests remain required. Do not send secrets in chat or commit them; use the approved secure configuration/authorization flow when a pilot is ready. No paid services, account registration, production mutation, merge, or deployment were undertaken for this handoff.
