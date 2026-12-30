---
pr: NNN
title: "fix(web): follow the account's clock on the database timeline"
date: 2026-12-30
area: web
crates:
  - "web"
paths:
  - "apps/web/src/features/database/components/grid-cell.tsx"
  - "apps/web/src/features/database/core/timeline-bar.test.ts"
  - "apps/web/src/features/database/core/timeline-bar.ts"
  - "apps/web/src/features/database/views/database-timeline-view.tsx"
  - "apps/web/src/lib/i18n/locales/en/database-editor.ts"
  - "apps/web/src/lib/i18n/locales/ru/database-editor.ts"
  - "apps/web/src/lib/i18n/locales/ru/markdown-editor.ts"
  - "apps/web/src/lib/i18n/locales/ru/tasks-view.ts"
  - "apps/web/src/lib/i18n/locales/ru/tutorials.ts"
  - "apps/web/src/lib/i18n/locales/translated-from.json"
  - "postmortems/2026/2026-12-30-prNNN-follow-the-clock-on-the-database-timeline.md"
severity: user-facing
source: written
---

# Follow the account's clock on the database timeline

[#NNN](https://github.com/rox-one/rox/pull/NNN)

## Symptom

A database timeline bar from 9:00 to 17:00 read `9 – 17` in Russian: numbers
that don't look like times. In the table the same range followed the account's
12- or 24-hour setting, so one row showed two clocks.

## Root cause

`Gantt.Root` takes the account's clock, and the Tasks and Projects timelines
pass it. The database timeline passed none, on purpose, while it was fixed to US
English. [#409](https://github.com/rox-one/rox/pull/409) gave it the interface
language, and the reason went away without the clock being added. Without a clock
the formatter leaves out the minutes on the hour, which suits only `9 AM`.

## Fix

- The database timeline passes the calendar preference to the chart and to its
  bars' times.
- `timelineBarTime` requires the clock, so leaving it out no longer compiles.
- Russian guides and database menus use one word for the timeline, and a cell's
  edit label no longer puts a second period after a shortened date.

## How it was found

Looking at the timeline in a browser in Russian with made-up rows. The first fix
wrote minutes on 24-hour locales; review showed the missing clock behind it.

## Prevention

A test writes a bar's times on both clocks.

## Prior art

- [pr1162](2026-12-12-pr1162-fit-projects-updated-header-translate-filter-and-time-tracking-text-follow-the-clock-on-timelines.md):
  gave the chart its `clock` and left the English-only database timeline out.
