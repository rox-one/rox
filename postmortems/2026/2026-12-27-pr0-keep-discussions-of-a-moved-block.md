---
pr: 0
title: "fix(md): keep the discussions of a block whose move failed"
date: 2026-12-27
area: "block-md"
paths:
  - "apps/web/src/features/block-md/comments/MessageCommentsProvider.tsx"
  - "apps/web/src/features/block-md/component/block-move.ts"
severity: user-facing
source: written
---

# fix(md): keep the discussions of a block whose move failed

## Symptom

When a block could not be moved to another document, it came back without its
discussions: those on the whole block were resolved, those on its text had lost
their place in it, and an unsent comment on it was gone.

## Root cause

The session that removes a block resolves the discussions on it and detaches
those on its text. A move takes the block out before the other document has
accepted it, so the comments code treated every attempt as a deletion.

## Fix

A move announces when it starts and when it settles. Between the two the
comments code only notes what was removed. Once the move settled, it acts on
what is still gone, so a block that came back keeps everything. Discussions do
not follow a moved block to the other document, as before.

## How it was found

Code review of the merged block pull requests.

## Prevention

Tests cover both outcomes of a move for a discussion on the whole block, one on
its text and an unsent comment, and check that the move announces its end only
after a failed block is back.

## Prior art

None found in the postmortems or the history.
