---
pr: 299
title: "fix(canvas): keep shapes visible when grouping meets ungrouping"
date: 2026-12-28
area: "canvas"
crates:
  - "graphics"
paths:
  - "packages/graphics/src/loro/schema.ts"
  - "packages/graphics/src/loro/scene-mapping.ts"
  - "packages/graphics/src/loro/README.md"
  - "packages/graphics/tests/loro.test.ts"
severity: user-facing
source: written
---

# fix(canvas): keep shapes visible when grouping meets ungrouping

[#299](https://github.com/rox-one/rox/pull/299).

## Symptom

On a shared canvas, when one person grouped shapes inside an outer group while
another person concurrently ungrouped that outer group, the inner group and its
shapes disappeared for both participants until the grouping edit was undone.

## Root cause

`writeScene` in `packages/graphics/src/loro/scene-mapping.ts` treated ungrouping
the same as deleting the group: removing the group from the projected forest
deleted its Loro tree node. When a concurrent peer created an inner group under
that outer group and reparented the shapes into it, Loro's delete-wins tree
semantics hid the entire subtree beneath the deleted outer group.

## Fix

Added an optional `dissolved` boolean register to `canvasNodeSchema`. When a
non-empty group is removed from `next` while at least one of its children stays
in the scene, `writeScene` marks the group `dissolved: true` instead of deleting
it and preserves dissolved groups in place without duplicating already-lifted
children. `readScene` recursively flattens dissolved groups into their enclosing
parent, lifting live children deterministically across every replica using their
captured world poses without emitting repair writes.

## How it was found

Tracked in issue #159 during collaborative canvas conflict-policy verification.

## Prevention

Added regression tests in `packages/graphics/tests/loro.test.ts` covering both
peer orders for concurrent group-inside-ungroup, undo of the ungroup, subsequent
edits to lifted shapes and siblings, and ungrouping the lifted inner group,
while keeping genuine delete-vs-group undo coverage.

## Prior art

- [#157](2026-12-28-pr157-keep-canvas-shapes-whole-after-undo.md): restored
  missing registers after undoing an edit that returned shapes from a deleted
  parent group; left the concurrent ungroup disappearance open as #159.
