---
pr: 217
title: "fix(contacts): find a person by the Rox address they show"
date: 2026-12-28
area: contacts
crates:
  - contacts_core
  - contacts_outbound
  - rox_user_id
paths:
  - "crates/comms/contacts/outbound/src/repository/shown_address.rs"
  - "crates/comms/contacts/core/src/service.rs"
  - "apps/web/src/lib/queries/contacts/directory.ts"
  - "apps/web/src/lib/core/component/RecipientSelector.tsx"
severity: user-facing
source: written
---

# fix(contacts): find a person by the Rox address they show

[#217](https://github.com/rox-one/rox/pull/217).

## Symptom

Typing the Rox address a person is shown by into a field that adds people found
nobody. The field offered to invite a new outside person with that address.

## Root cause

Hiding the sign-in address changed what the app shows, not what it searches.
Contact search, on the device and on the server, matches the address inside the
user id, which stays the sign-in one. The server read of people named by a text
also gave up on any text with an "@", since no name is an address.

## Fix

That read now takes a whole Rox address, finds whose it is and runs the usual
search with the address in their id. The usual search reads only the viewer's
contacts and team, so it tells nothing about anyone else. The web lists that
person first, marked with the typed address, and the picker treats both
addresses as theirs.

## How it was found

By typing a shown address into the app after an account had switched to one.

## Prevention

Tests look a teammate up by the shown address in both directories, and check
that a stranger and a person who does not show the address are not found. Web
tests cover the list, an excluded person, a failed answer and a typed address
that is committed or already added.

## Prior art

- [Names in pushes](2026-12-28-pr205-name-people-in-pushes-by-the-address-they-show.md)
  and [names in chat lists](2026-12-28-pr187-name-people-by-the-shown-handle.md):
  the same split between the id and the shown address, in what is displayed.
- [Match a recipient's local part](2026-12-09-pr474-match-recipient-address-local-part-in-universal-input.md):
  the same pickers, for part of an address.
