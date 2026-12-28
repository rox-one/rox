---
pr: 155
title: "feat(local-services): lighter notes, queues and keys that survive a stop"
date: 2026-12-28
area: "local-services"
crates:
  - "document_storage_service"
  - "local_services_core"
  - "local_services_outbound"
  - "macrod_cli"
  - "xtask_local"
paths:
  - "crates/ai/local_services/AGENTS.md"
  - "crates/ai/local_services/core/src/bundle.rs"
  - "crates/ai/local_services/core/src/bundle/test.rs"
  - "crates/ai/local_services/core/src/catalog.rs"
  - "crates/ai/local_services/core/src/ports.rs"
  - "crates/ai/local_services/core/src/service.rs"
  - "crates/ai/local_services/core/src/service/test.rs"
  - "crates/ai/local_services/core/src/status/test.rs"
  - "crates/ai/local_services/outbound/src/compose.rs"
  - "crates/ai/local_services/outbound/src/compose/test.rs"
  - "crates/ai/local_services/outbound/src/queues.py"
  - "crates/ai/local_services/outbound/src/search_fill.sh"
  - "crates/ai/local_services/outbound/src/test_queues.py"
  - "crates/ai/roxd/cli/src/local_services.rs"
  - "docs/design/roxd-local-install.md"
  - "postmortems/2026/2026-12-28-pr155-lighter-notes-queues-and-keys-that-survive-a-stop.md"
  - "services/document_storage_service/src/config.rs"
  - "services/document_storage_service/src/server.rs"
  - "tooling/xtask/crates/xtask_local/src/local/cli.rs"
  - "tooling/xtask/crates/xtask_local/src/local/localstack.rs"
  - "tooling/xtask/crates/xtask_local/src/local/resources.rs"
  - "tooling/xtask/crates/xtask_local/src/local/resources/test.rs"
severity: user-facing
source: written
---

# feat(local-services): lighter notes, queues and keys that survive a stop

[#155](https://github.com/rox-one/rox/pull/155).

## Symptom

After `roxd local down` and `up` the app answered as before, while background
work was dead: deletions, notifications, finishing uploads, filling search. The
document server and LocalStack each used about half a processor core while idle.

## Root cause

LocalStack's community image keeps DynamoDB tables in its volume and forgets
queues, bucket settings and KMS keys when it stops, although the volume and
`PERSISTENCE` suggest otherwise. In development the launcher creates them again
on every start, and nothing did so for a local installation. The queue
consumers retried a missing queue without a pause. Credentials sealed with the
lost keys could not have been opened again.

## Fix

A script mounted into LocalStack's ready hook puts back keys, queues and
buckets, and the health check waits for it. The keys are made once and kept in
the service's own volume. A damaged key file stops the start.

## How it was found

By measuring idle processor time after a restart while looking for ways to
use less memory. The 20 actions repeated after each stop had all passed,
because none of them waits for background work.

## Prevention

`test_queues.py` checks that a key is made once, kept and never replaced;
`compose/test.rs` that the script, the list and the health check are in the
Compose file; the stand check now compares queues, buckets and an old sealed
text across a full stop. The consumers' retry without a pause is unchanged.

## Prior art

- [#142](https://github.com/rox-one/rox/pull/142): another part of the hosted
  setup, the upload event, that nothing did on a self-hosted stack.
- `3a0023479a` (#6337): a LocalStack health check that needed DNS held the
  whole stack; the new check asks `localhost` only.
- `15c50190e2` (#7831): kept LocalStack's container between runs in
  development, which hides the same loss there.
