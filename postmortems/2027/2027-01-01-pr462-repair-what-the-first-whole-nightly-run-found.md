---
pr: 462
title: "fix(ci): repair what the first whole nightly run found"
date: 2027-01-01
area: "ci"
crates:
  - "agent_mailbox_outbound"
  - "agent_mailbox_cli"
  - "account_manager_scope"
  - "code_execution_outbound"
  - "image_generation_outbound"
  - "backend_integration_tests"
  - "xtask_workflows"
  - "web"
paths:
  - "apps/web/scripts/cache-wasm/upload-brotli-to-s3.test.ts"
  - "apps/web/scripts/web-hosted.test.ts"
  - "apps/web/src/features/database/core/timeline-bar.test.ts"
  - "apps/web/src/features/entity/tests/timestamp.test.ts"
  - "apps/web/src/features/next-soup/soup-view/soup-view-context.mount.test.tsx"
  - "apps/web/tests/functional/task-tree.spec.ts"
  - "apps/web/tests/ui/auth/README.md"
  - "apps/web/tests/ui/auth/auth.browser.e2e.ts"
  - "apps/web/tests/ui/auth/fixture-page.ts"
  - "crates/ai/code_mode/code_execution/outbound/src/deno/exit/test.rs"
  - "crates/ai/primitives/image_generation/outbound/src/static_files/test.rs"
  - "crates/ai/teammates/agent_mailbox/cli/tests/end_to_end.rs"
  - "crates/ai/teammates/agent_mailbox/outbound/src/pg.rs"
  - "crates/testing/backend_integration_tests/tests/crm/company_deal_copy.rs"
  - "crates/types/models/account_manager_scope/src/catalog.rs"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/build_desktop_on_tag/test.rs"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/firecracker_image_rollout/test.rs"
severity: ci
source: written
---

# fix(ci): repair what the first whole nightly run found

[#462](https://github.com/rox-one/rox/pull/462).

## Symptom

On 1 January the scheduled `Main Tests` ran the whole server suite on GitHub
for the first time: 19 of 43,273 tests failed. Six web unit tests and fourteen
browser tests failed as well.

## Root cause

- The Nix shell sets `BASH_ENV`, which every non-interactive `bash` reads, so
  the real programs came back in front of the stubs eleven tests put on `PATH`.
- A refused send from a revoked mailbox dropped its transaction. sqlx rolls a
  dropped one back later, and the index walk (`FOR UPDATE SKIP LOCKED`) skips a
  row that is still locked.
- `GET /passwords/personal-vault` was missing in the account manager catalog.
- One test makes the schema again on a pool whose connections remember the ids
  of the old types.
- Two Deno tests counted the warnings of every library. Which library warns on
  GitHub is not known.
- Tests were not changed with the product: the request's `content_length`, the
  signed archive script, the hidden address, six digit codes and the sign-in
  card in place of the sign-up slides.
- Two date tests used the real clock, and the year changed.
- A drag limit of 80 ms was close to what a busy machine needs.

## Fix

The send rolls its transaction back before it answers, and the catalog has the
route. The tests remove `BASH_ENV`, open a new pool per round, use a fixed
clock, and describe the product as it is. The Deno tests count the warnings of
code execution and print them.

## How it was found

By reading the logs of the scheduled run, then running the failed tests locally.

## Prevention

A test that puts stubs on `PATH` and starts `bash` removes `BASH_ENV`. A test
of what a date looks like fixes the clock. A transaction whose row someone else
may skip is rolled back explicitly, not by dropping it.

## Prior art

- [#443](../2026/2026-12-31-pr443-let-the-server-suite-run-to-its-end-and-fix-what-it-found.md): let the server suite reach its end.
- [#396](../2026/2026-12-30-pr396-run-the-main-tests-on-the-apps-postgres-version-and-in-english.md), [#360](../2026/2026-12-30-pr360-let-the-nightly-server-and-web-unit-tests-run-to-the-end.md): earlier repairs of the nightly run.
