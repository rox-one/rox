---
pr: 178
title: "fix(auth): let an invited Rox address finish sign-up and hide more sign-in addresses"
date: 2026-12-28
area: auth
crates:
  - rox_db_client
  - authentication_service
  - channels_outbound
  - contacts_outbound
paths:
  - "crates/rox_db/rox_db_client/src/user/handles.rs"
  - "crates/rox_db/rox_db_client/src/user/claim_handle.rs"
  - "services/authentication_service/src/service/activation.rs"
  - "services/authentication_service/src/api/login/passkey.rs"
  - "crates/comms/channels/outbound/src/channel_name.rs"
  - "crates/comms/contacts/outbound/src/names.rs"
  - "apps/web/src/lib/core/component/RecipientSelector.tsx"
severity: user-facing
source: written
---

# An invitation blocked the person it was meant for

## Symptom

A person invited to a `@rox.one` address could ask for a code, enter it and pass
the passkey prompt. The last step then answered 409: the handle is taken. No
retry helped.

Separately, a person who chose to be shown by their Rox address was still shown
by the address they sign in with in three places: the picker that adds people to
a channel, a mention in a document discussion, and the title of a direct chat.

## Root cause

Claiming a handle checks that nobody else has `<handle>@rox.one`, as a sign-in
address or as an open invitation. The check leaves out the claiming account's
own address, which it read from `rox_user`. During sign-up that row does not
exist yet: it is written in the same transaction, after the handle. So the
person's own invitation counted as somebody else's.

The three places built a name from the user id, which contains the sign-in
address, whenever the person had no display name.

## Fix

The claim takes the address the caller has verified and leaves that one out too.
Only sign-up passes it, from the session the emailed code opened, never from the
request body. Every other claim passes nothing and is checked as before.

A handle somebody else holds is now refused when the code is requested, so it is
not found out at the last step.

Names without a display name fall back to the shown handle. The picker, the
mention and the recipients of a message use the shown address.

## How it was found

A full sign-up of an invited person on a local stand, and a look at every screen
with a person whose sign-in address is hidden. The tests of the claim passed:
they created the account's row first, which sign-up does not.

## Prevention

- `an_invited_rox_address_registers_with_its_own_handle_even_after_an_interruption`
  and `a_stranger_cannot_register_with_an_invited_persons_handle` go through the
  passkey registration itself, so the claim runs before the account's row exists.
- Tests for the names of channels and contacts, the picker, the mention and the
  recipients use a person whose sign-in address differs from the shown one.

## Prior art

- PR 169 added the check and the invitations to `@rox.one` addresses.
- PR 170 keeps protected names for their owners in the same function. Both rules
  stay: a protected name still needs its owner's invitation or address.
- No earlier postmortem covers a check that reads a row the same transaction has
  not written yet.
