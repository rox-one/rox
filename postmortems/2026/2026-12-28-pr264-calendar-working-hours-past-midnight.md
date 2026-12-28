---
pr: 264
title: "fix(calendar): mark working hours that end at or after midnight"
date: 2026-12-28
area: calendar
crates: []
paths:
  - "apps/web/src/features/calendar/components/CalendarGrid.test.tsx"
  - "apps/web/src/features/calendar/components/CalendarGrid.tsx"
  - "apps/web/src/features/calendar/utils/working-hours.ts"
severity: user-facing
source: written
---

# fix(calendar): mark working hours that end at or after midnight

[#264](https://github.com/rox-one/rox/pull/264)

## Symptom

With a working day set to end at midnight, or to run into the next day such as
22:00 to 06:00, the day and week views marked no working hours: every hour of
every day was shaded as time off. The month view and the all-day row were right.

## Root cause

The settings offer the end of the day as a clock time from 00:00 to 23:30, and
any end can follow any start. The grid passed both to FullCalendar unchanged.
FullCalendar reads them as offsets from the start of the same day, and its hour
grid drops a range whose end is not after its start.

## Fix

An end at or before the start now counts past 24 hours: 00:00 becomes 24:00 and
06:00 becomes 30:00. Equal times cover the whole day. The stored settings stay
as they are.

Day cells would then count the day after a night shift as a working day too, so
Saturday would lose its shading after a Friday night. The month view therefore
gets the working days without hours, and the all-day row ignores time that runs
past midnight.

## How it was found

Code review of the change that added working hours to the calendar.

## Prevention

The grid test renders the week and the month for a normal day, a day that ends
at midnight, a night shift and equal times. It counts the shaded blocks of one
working day and checks which day off is shaded first.

## Prior art

None found for working hours. The "Copy availability" settings avoid the case
by moving the other end of the range.
