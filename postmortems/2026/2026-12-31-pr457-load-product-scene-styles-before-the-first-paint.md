---
pr: 457
title: "fix(marketing): load product scene styles before the first paint"
date: 2026-12-31
area: "marketing"
crates:
  - "marketing"
paths:
  - "apps/marketing/README.md"
  - "apps/marketing/src/features/marketing/views/ProductPage.tsx"
severity: user-facing
source: written
---

# fix(marketing): load product scene styles before the first paint

[#457](https://github.com/rox-one/rox/pull/457).

## Symptom

The code block in the hero of `/sdk` grew from 144 to 200 px after the first
paint, a layout shift of 0.13 on the live site.

## Root cause

`page-scenes.css` was imported only by `page-scenes.ts`, which loads after the
first paint. The scene is prerendered, but the build copies into a page only
rules from stylesheets the page links, so the scene's own rules were missing.

## Fix

`ProductPage.tsx` imports the stylesheet, so its rules are in the page's HTML.

## How it was found

Measuring the live site after a publish. A local server answers too fast for
the shift to show on every run.

## Prevention

The marketing README states the rule. To check a page, block its script and
stylesheet files and compare the heights in the hero with the finished page.

## Prior art

- #456: reserved the height of the scene frame, which hid the shift locally.
- #432: earlier layout corrections of the same pages.
