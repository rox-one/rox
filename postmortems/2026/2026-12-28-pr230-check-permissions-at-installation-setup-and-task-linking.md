---
pr: 230
title: "fix(github): check permissions at installation setup and task linking"
date: 2026-12-28
area: github
crates:
  - "github_core"
  - "github_outbound"
paths:
  - "crates/integrations/github/core/src/service/sync.rs"
  - "crates/integrations/github/outbound/src/github_sync_client.rs"
  - "crates/integrations/github/outbound/src/pg_github_sync_repo.rs"
severity: user-facing
source: written
---

# fix(github): check permissions at installation setup and task linking

[#230](https://github.com/rox-one/rox/pull/230).

## Symptom

None reported. The permission checks at installation setup and at task linking
were less strict than the rest of the GitHub code.

## Root cause

Setup and linking each had a check of their own instead of the shared rule that
an installation reaches only what its sources reach.

## Fix

- Setup asks GitHub for the person's role on the installation's repositories
  and associates only an installation they administer.
- Webhook events link the tasks of the installation's sources: a team's tasks,
  a user's own tasks and the tasks shared with either for editing. A failed
  read links nothing.

## How it was found

Code reading.

## Prevention

Tests in `github_core` for setup and for every event that links tasks, and in
`github_outbound` for the query and the paging of the repository list. The rule
is in `crates/integrations/github/AGENTS.md`.

## Prior art

None found. Searched `postmortems/` and the history of
`crates/integrations/github` for installation, claim and task link.
