---
pr: 396
title: "fix(ci): run the main tests on the app's Postgres version and in English"
date: 2026-12-30
area: "ci"
crates:
  - "xtask_workflows"
  - "web"
paths:
  - ".agents/skills/query-review/measuring-plans.md"
  - ".agents/skills/query-review/table-sizes.md"
  - ".github/workflows/cloud_storage_tests.yml"
  - ".github/workflows/email_e2e.yml"
  - ".github/workflows/email_e2e_browser.yml"
  - ".github/workflows/mail_tests.yml"
  - ".github/workflows/train_bisect.yml"
  - ".pi/agents/db-checker.md"
  - "apps/web/docs/playwright-debugging.md"
  - "apps/web/src/features/account-manager/account-manager-card.test.tsx"
  - "apps/web/src/features/billing-lab/views/team-previews.test.tsx"
  - "apps/web/src/features/block-database/queries/board-positions.test.tsx"
  - "apps/web/src/features/channel/use-message-participants.test.ts"
  - "apps/web/src/features/crm/components/tool-pipelines.test.ts"
  - "apps/web/src/features/database/views/database-board-pending-moves.test.tsx"
  - "apps/web/src/features/database/views/database-board-switch.test.tsx"
  - "apps/web/src/features/next-soup/soup-view/empty-states.test.tsx"
  - "apps/web/src/features/universal-input/actions.test.ts"
  - "apps/web/tests/functional/pipeline-assignee-picker.spec.ts"
  - "apps/web/tests/functional/task-columns.spec.ts"
  - "apps/web/tests/functional/task-tree.spec.ts"
  - "apps/web/tests/functional/task-tree/data.ts"
  - "apps/web/tests/functional/token-usage.spec.ts"
  - "apps/web/tests/kb/playwright.config.ts"
  - "apps/web/tests/ui/comments/playwright.config.ts"
  - "apps/web/tests/ui/database/compact-table.browser.e2e.ts"
  - "apps/web/tests/ui/database/playwright.config.ts"
  - "apps/web/tests/ui/local-runtime/playwright.config.ts"
  - "apps/web/tests/ui/local-runtime/setup.browser.e2e.ts"
  - "docs/development/database.md"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/code_check_cloud_storage.rs"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/code_check_cloud_storage/test.rs"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/scripts/configure_postgres.sh"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/scripts/email_e2e_postgres.sh"
severity: ci
source: written
---

# fix(ci): run the main tests on the app's Postgres version and in English

[#396](https://github.com/rox-one/rox/pull/396).

## Symptom

In `Main Tests`, the server shards stopped while preparing their database, the
browser job was cut off after 60 minutes, and 23 web tests failed.

## Root cause

CI ran PostgreSQL 14 to match a hosted database this app no longer uses, and a
migration of 22 December needs 15. #229 gave English to the functional browser
suite only; the others kept waiting for English names in a Russian interface.
Tests written for sign-in addresses were not updated when the app hid them.

## Fix

CI runs PostgreSQL 18, the version in `docker/rox-node/data.compose.yml`. The
four remaining suites choose English. The tests expect the name or the shown
address. The task tree test waits until the dragged row rests at its target.

## How it was found

Earlier failures hid these: a stale package hash stopped the server shards, and
memory limits stopped the unit tests. The job logs named the migration. Every
suite after the cut-off was then run locally, not only the one that failed.

## Prevention

`docs/development/database.md` and the browser test guide name both rules.
Nothing checks that CI's Postgres matches production's.

## Prior art

- #229 (2026-12-28): the same language cause in the functional suite.
- #360 (2026-12-30): removed the failures that hid these.
- #370 (2026-12-30): too many browsers for the machine.
