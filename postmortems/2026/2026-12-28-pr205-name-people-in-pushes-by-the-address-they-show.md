---
pr: 205
title: "fix(notifications): name people in pushes by the address they show"
date: 2026-12-28
area: notifications
crates:
  - notification_core
  - notification_outbound
  - notification_service
  - call_core
  - call_outbound
paths:
  - "services/notification_service/src/shown_push_titles.rs"
  - "crates/notifications/notification/core/src/models/request.rs"
  - "crates/notifications/notification/outbound/src/shown_addresses.rs"
  - "crates/comms/call/core/src/service/channel_startup.rs"
  - "crates/comms/call/outbound/src/pg_call_repo.rs"
severity: user-facing
source: written
---

# Phone pushes named people by a hidden address

## Symptom

A push about a message, a reply, a reaction or a mention was titled with the
first part of the sender's sign-in address, also when they show another one. A
ringing phone showed the whole sign-in address of a caller without a name.

## Root cause

The service that sends a notification writes the push title from the sender's id
and has no way to read which address the person shows. The last step before a
push is sent replaces whole addresses only, and part of one is no address. The
ring of a call takes another way and never passes that step.

## Fix

The notification service takes notifications from a queue while the sender and
the metadata are still with them. It writes the title again from the shown ids
there, with the same function that wrote it. A title that differs from the
event's own is left alone. A call reads the shown address before it falls back
to the caller's own.

## How it was found

By reading every place that takes a name from a user id, after the same leak was
fixed in chat lists and digest letters.

## Prevention

Tests send a reaction and a reply through the queue for a person who hides their
address and for one who does not, and check that nothing leaves the queue while
the choices cannot be read. A test covers what a ringing phone shows, a failed
read included.

## Prior art

- [Names in chat lists and digests](2026-12-28-pr187-name-people-by-the-shown-handle.md):
  the same cause in two other places. It named push titles as left open.
