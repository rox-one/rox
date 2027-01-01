---
pr: 463
title: "fix(home): say when a meeting starts and name the team at once"
date: 2027-01-01
area: home
crates: []
paths:
  - "apps/web/src/features/home/"
  - "apps/web/src/features/meetings/core/upcoming-event-when.ts"
  - "apps/web/src/features/calendar-view/open-meeting.ts"
severity: user-facing
source: written
---

## Symptom

Three things on Home misled people.

- "Meetings and calls" showed how long ago a meeting was edited. A meeting of
  next month that someone had just changed stood above the one in an hour, and
  no row said when anything starts.
- "Team online" showed the start of each email address instead of the name on
  the first open. The names appeared only when the list was next refreshed.
- In the Mercury theme nobody looked online: the rows had no "Online" mark at
  all. In no theme did a row show a face.

## Root cause

- The widget was a list of the entities that changed last, filtered to calendar
  events and calls. That list carries the time of the change, not the start.
- A row was built once per member, and its label was read at that moment. Solid
  runs the builder of a mapped row untracked, so a name that loaded later never
  reached the row.
- The Mercury row draws a column for the kind of a row and has no place for the
  badge other themes show. The online mark was such a badge, so it was dropped
  without a trace.

## Fix

- Meetings come from the calendar, the same query the daily brief uses: the
  person's own ones of the next seven days, by start. One under way says so.
  The latest calls follow below, with their age.
- The label of a team row is a getter, so it follows the name.
- A row can carry its own leading picture and a live mark. Both themes draw
  them: a face with a green dot, and "Online" in words.

## How it was found

Comparing Home with what a working day needs, in a browser with both themes.

## Prevention

- `home-widgets.spec.ts` answers the calendar and the names late, and expects
  start times and names in an ordinary theme and in Mercury.
- `home-dashboard.spec.ts` expects the online mark in both themes.
- Unit tests cover the order of the agenda and a name that arrives after its
  row.

## Prior art

- [PR 33](../2026/2026-12-27-pr33-home-shows-only-real-data.md): widgets titled
  "today" listed the most recently changed items. That fix made the text admit
  it; this one shows what the title promises.
