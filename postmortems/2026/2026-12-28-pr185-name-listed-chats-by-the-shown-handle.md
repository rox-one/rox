---
pr: 185
title: "fix(channels): name listed chats by the shown handle"
date: 2026-12-28
area: channels
crates:
  - channels_outbound
paths:
  - "crates/comms/channels/outbound/src/pg_channels_repo.rs"
  - "crates/comms/channels/outbound/src/channel_name/test.rs"
severity: user-facing
source: written
---

# The channel list kept naming a chat by a hidden address

## Symptom

A direct chat with a person who has no name and is shown by their Rox address
was titled with the first part of the address they sign in with. The sidebar,
the chat's header, its message field and the mention menu all showed it. An
agent asked about the same chat named it correctly.

## Root cause

Channel names are resolved in two places. PR 179 taught one of them, used by
agents, notifications and search, to fall back to the shown handle. The channel
list reads names with its own query and resolves them in its own function, which
still fell back to the sign-in address.

## Fix

The list's name read adds the shown handle for people without a name. Both reads
now share the query for handles, and both treat a blank name as no name.

## How it was found

A repeat run of the release on a stand, with a person whose sign-in address is
hidden, compared with the server's answer for the same chat.

## Prevention

The test for a direct chat with a nameless person now asks the list's name read
too, with no name, a blank name and a real name.

## Prior art

- [An invited Rox address could not finish sign-up](2026-12-28-pr179-invited-rox-address-finishes-sign-up.md):
  the same leak in the other resolver. It was called done after a check of the
  function that was changed, not of every reader of names.
