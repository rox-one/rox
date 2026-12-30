---
pr: 367
title: "fix(calendar): stop reading the iCloud calendar of a closed account"
date: 2026-12-30
area: calendar
crates:
  - calendar_events_outbound
  - calendar_service
paths:
  - "crates/calendar/calendar_events/outbound/src/icloud_connection.rs"
  - "crates/calendar/calendar_events/outbound/src/icloud_sync.rs"
  - "crates/calendar/calendar_events/outbound/src/icloud_sync/test.rs"
  - "docs/architecture/icloud-calendar.md"
  - "services/calendar_service/src/api/icloud.rs"
severity: user-facing
source: written
---

# Stop reading the iCloud calendar of a closed account

[#367](https://github.com/rox-one/rox/pull/367)

## Symptom

Three defects of the private iCloud calendar, which is off by default:

- The background reader kept signing in to Apple with the stored app password of
  a closed or suspended account.
- After a disconnect the password was erased, but every cached event stayed in
  the database for good. The same happened when a calendar was unselected.
- "Sync now" answered 409 for ten minutes after each successful read, and the
  page said that the sync was unavailable.

## Root cause

- `due` and `assert_current` checked the connection and its owner, not the status
  of the owner's account. Closing an account leaves its connections in place.
- `release` and `set_selected` moved the generation on, which hides the events
  from every reader, and nothing deleted them.
- The manual route used the worker's claim, which asks for `next_due_at <= now()`.

## Fix

- `owner_open!` is one SQL condition used where a read is scheduled, claimed and
  committed, where a write is admitted and recorded, and where the password is
  opened. Discovery, connect and reconnect refuse such an account before they
  contact Apple.
- `erase_events` deletes the cached events and the text of unfinished writes in
  the transaction of the disconnect, the reconnect, the rejected password or the
  unselecting.
- `claim` takes the reason of the read. An owner's request is admitted a minute
  after the last complete read. After one recorded as failed or unfinished it waits
  for the schedule, so repeated presses can't load Apple.

Rows that earlier disconnects left behind are not cleaned up.

## How it was found

Reading the iCloud code of merged pull requests that nobody had reviewed. The
store test also compared times in nanoseconds with the microseconds Postgres
keeps, and failed here for that; it now uses
microseconds.

## Prevention

The store test closes, suspends and restores the account around each step, and
counts the cached rows after unselecting, reconnecting and disconnecting.

## Prior art

- [#144](https://github.com/rox-one/rox/pull/144): every queue of background work
  needs its own check of the account's status.
- [#33](https://github.com/rox-one/rox/pull/33): closing commits before the cleanup
  runs, so the check belongs in the claim.
- [#295](https://github.com/rox-one/rox/pull/295): what a disconnected mailbox left
  behind is deleted together with the disconnect.
