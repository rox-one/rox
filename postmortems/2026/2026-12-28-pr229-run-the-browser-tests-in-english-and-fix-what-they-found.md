---
pr: 229
title: "fix(web): run the browser tests in English and fix the task tree, canvas and label focus they found"
date: 2026-12-28
area: web
crates: []
paths:
  - "apps/web/src/features/tasks-view/components/task-list/TaskGridLayout.tsx"
  - "apps/web/src/features/routines/views/routine-detail.tsx"
  - "apps/web/src/features/email-view/components/EmailLabelManager.tsx"
  - "apps/web/src/lib/i18n/locales/ru/view-menus.ts"
  - "apps/web/tests/"
severity: user-facing
source: written
---

# [#229](https://github.com/rox-one/rox/pull/229) fix(web): run the browser tests in English and fix the task tree, canvas and label focus they found

**Symptom.** 165 functional browser tests failed on `main`. Under them were real
defects: in the task tree the thread lines ended below the row they lead to;
after steps were reordered on a routine's canvas the selection jumped to the
first step and the "Step order before and after" notice never came; after a
label was created with the keyboard, focus was lost instead of returning to the
name field; one filter label was cut off in Russian.

**Root cause.**

- The interface starts in Russian, and the suites look for English names. The
  local flag server also answered only plain keys, while product capabilities
  read `<key>-v2`, so a test could not switch one off.
- Rows shrink with the content size (90 % by default), but the tree's line
  geometry was in plain rem.
- `flow={hasFlow() ? flowPanel : undefined}` was read inside the effect that
  draws the panel. Every refetch of the routine ran it again, and the canvas
  was built anew in the middle of its own save.
- A button that was just disabled stays `document.activeElement` until the next
  frame, so the check for lost focus passed over it.

**Fix.** The functional suite starts in English and at the standard content
size, and flags are served under both keys. The line geometry follows
`--content-scale`. The panel is held in a memo. `focusLost` counts a disabled
control as lost. The Russian label is shorter.

**How it was found.** By running the suite in a browser and following each
failure that English did not cure.

**Prevention.** The existing browser tests cover the canvas and the focus. A new
one measures the tree's lines at three content sizes.

**Prior art.** [#881](https://github.com/macro-inc/macro-internal/pull/881)
introduced the focus hand-over in the labels dialog;
[#784](https://github.com/macro-inc/macro-internal/pull/784) fixed another box
that a refetch rebuilt while it was saving. The content size came later than
the tree's lines and did not reach their constants.
