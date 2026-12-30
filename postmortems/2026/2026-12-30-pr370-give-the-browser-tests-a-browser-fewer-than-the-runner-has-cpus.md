---
pr: 370
title: "fix(ci): give the browser tests a browser fewer than the runner has CPUs"
date: 2026-12-30
area: "ci"
crates:
  - "xtask_workflows"
  - "web"
paths:
  - ".github/workflows/web-app-tests.yml"
  - "apps/web/docs/playwright-debugging.md"
  - "apps/web/tests/functional/email-labels.spec.ts"
  - "apps/web/tests/functional/optimistic-mutations.spec.ts"
  - "apps/web/tests/functional/playwright.config.ts"
  - "apps/web/tests/functional/whatsapp-linked.spec.ts"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/github_hosted.rs"
  - "tooling/xtask/crates/xtask_workflows/src/workflows/github_hosted/test.rs"
severity: ci
source: written
---

# fix(ci): give the browser tests a browser fewer than the runner has CPUs

[#370](https://github.com/rox-one/rox/pull/370).

## Symptom

In `Main Tests`, one functional shard lost 45 of 432 tests and took 32 minutes.
The tests failed on deadlines or on a page object that did not exist yet.

## Root cause

The suite started 8 browsers, a number meant for a machine with 16 CPUs. #139
moved the job to GitHub's 4 CPUs and adjusted the server tests' threads, but not
the browsers. Recording a trace of every test, which CI never uploaded, took more
of the same CPUs.

## Fix

Three browsers on GitHub's machines and no trace in CI. Shorter tests then met
connections the preview server had just closed, so three suites retry the
request, as `move-to-folder` already did.

## How it was found

A passing test took a median of 27 seconds in the job log. The same commit on a
4 CPU machine failed 18 of 64 tests with 8 browsers and none with 3.

## Prevention

`the_browser_suite_leaves_a_cpu_free` fails when the hosted job starts as many
browsers as it has CPUs.

## Prior art

- #139 (2026-12-21): moved `Main Tests` to GitHub's machines.
- #88 (2026-12-16): the same move for the pull request checks.
