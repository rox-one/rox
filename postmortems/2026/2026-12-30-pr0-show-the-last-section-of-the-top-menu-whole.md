---
pr: 0
title: "fix(ui): show the last section of the top menu whole"
date: 2026-12-30
area: "ui"
crates: []
paths:
  - "apps/web/src/components/app/sidebar-next/top-nav-bar.tsx"
  - "apps/web/src/lib/i18n/locales/ru/entity-actions.ts"
  - "apps/web/tests/functional/button-group-focus.spec.ts"
severity: user-facing
source: written
---

# fix(ui): show the last section of the top menu whole

[#0](https://github.com/rox-one/rox/pull/0)

## Symptom

With the navigation on top, a window too narrow for every section showed the
last one cut off at the edge. That section was missing from the More menu too.

## Root cause

The bar measures where each child of the section list ends to see how many fit.
The selection lens was added as the first child of that list, so the lens was
counted as a section: one section more than fits was shown, in the width of one
less. The lens also stands where the chosen section does. From the code, a
chosen section past the edge would have hidden every section; this was not
tried in a browser.

## Fix

Only the list's `li` children are measured. The lens stays first in the list,
where its own code expects it.

## How it was found

Four browser tests that check the middle of the menu failed in a run on GitHub
and failed the same way locally, by up to 46 px. They measure the buttons, so the
cut one counted too. The menu itself stood in the middle.

## Prevention

The four tests cover it: they fail on the old code and pass on the new one.
Browser suites run on no pull request, only in Main Tests after the merge, so
run `app-navigation.spec.ts` locally after a change to the bar or to the lens.
Pick the elements to measure by what they are, not by being a child.

A corner radius in `button-group-focus.spec.ts` was compared with a fixed 8 px
and failed when the site look made it 10 px. It is now compared with the group.

The same run showed a Russian label for linking a task to GitHub cut short in
its row, caught by `tests/ui/i18n`. The label is shorter now.

## Prior art

None for this cause. Related:

- [#280](2026-12-28-pr280-keep-the-mercury-lens-behind-the-chosen-option.md):
  the same lens, with another cause.
