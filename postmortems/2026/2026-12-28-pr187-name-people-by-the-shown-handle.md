---
pr: 187
title: "fix(notifications): name people by the shown handle in chat lists and digests"
date: 2026-12-28
area: notifications
crates:
  - channels_outbound
  - notification_outbound
  - notification_service
paths:
  - "crates/comms/channels/outbound/src/pg_channels_repo.rs"
  - "crates/comms/channels/outbound/src/channel_name/test.rs"
  - "crates/notifications/notification/outbound/src/shown_addresses.rs"
  - "crates/notifications/notification/outbound/src/shown_addresses/test.rs"
  - "services/notification_service/src/main.rs"
severity: user-facing
source: written
---

# Chat lists and digest letters kept naming people by a hidden address

## Symptom

A direct chat with a person who has no name and is shown by their Rox address
was titled with the first part of the address they sign in with. The sidebar,
the chat's header, its message field and the mention menu all showed it. An
agent asked about the same chat named it correctly. Digest letters named the
sender of a notification the same way.

## Root cause

Channel names are resolved in two places. PR 179 taught one of them, used by
agents, notifications and search, to fall back to the shown handle. The channel
list reads names with its own query and resolves them in its own function, which
still fell back to the sign-in address.

Finished letters pass a last step that replaces hidden addresses. A digest calls
a sender by the part before the "@" only, so that step has no address to find.

## Fix

The list's name read adds the shown handle for people without a name. Both reads
now share the query for handles, and both treat a blank name as no name.

A claimed digest gets the ids of the shown addresses, in its senders and in its
metadata, before the letter is written. The reader's own id and the words of
messages stay as they are. Stored notifications do not change.

Titles of phone pushes are written by the services that send them and still use
the first part of the sign-in address. They are not part of this fix.

## How it was found

A repeat run of the release on a stand, with a person whose sign-in address is
hidden, compared with the server's answer for the same chat. The digest was
found by reading every place that takes a name from a user id.

## Prevention

The test for a direct chat with a nameless person now asks the list's name read
too, with no name, a blank name and a real name. New tests claim a digest for
another reader, for the person themselves, and while the database is closed.

## Prior art

- [An invited Rox address could not finish sign-up](2026-12-28-pr179-invited-rox-address-finishes-sign-up.md):
  the same leak in the other resolver. It was called done after a check of the
  function that was changed, not of every reader of names.
