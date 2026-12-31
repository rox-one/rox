---
pr: 434
title: "fix(github): keep tasks completed when a merged pull request is edited"
date: 2026-12-31
area: "github"
crates:
  - "github"
paths:
  - "crates/integrations/github/core/src/models/sync.rs"
  - "crates/integrations/github/core/src/service/sync/handle_pr.rs"
  - "crates/integrations/github/core/src/service/sync/test/branches.rs"
severity: user-facing
source: written
---

# fix(github): keep tasks completed when a merged pull request is edited

[#434](https://github.com/rox-one/rox/pull/434).

## Symptom

Merging a pull request completed its task. Seconds later the task was In Review
again and stayed there.

## Root cause

`handle_pr_edit` set In Review on every `edited` event. GitHub sends that event
for closed pull requests too, for example when a bot adds a footer to the
description after the merge.

## Fix

`task_status_for_event` gives no status for an edit of a closed pull request,
and `handle_pr_edit` takes its status from there. The edit still links tasks.

## How it was found

Checking a trial task on hosted Rox after a merge. The task's history showed
Completed, its status field In Review, and the last write matched the time of
the bot's edit.

## Prevention

`editing_a_closed_pull_request_keeps_the_status_of_its_tasks` covers an edit of
an open, a merged and a closed pull request.

## Prior art

- [#230](https://github.com/rox-one/rox/pull/230) checks permissions in the same
  handlers. It did not touch the statuses.
