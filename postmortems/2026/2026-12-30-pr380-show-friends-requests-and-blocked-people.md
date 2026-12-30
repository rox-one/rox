---
pr: 380
title: "fix(contacts): show friends, requests and blocked people, and keep saved notes"
date: 2026-12-30
area: contacts
crates:
  - "web"
paths:
  - "apps/web/src/features/settings/rox-account/ContactsDirectory.tsx"
  - "apps/web/src/features/settings/rox-account/__tests__/rox-account.test.tsx"
  - "apps/web/src/features/settings/rox-account/api.ts"
  - "apps/web/src/features/settings/rox-account/types.ts"
  - "apps/web/src/lib/i18n/locales/en/rox-account.ts"
  - "apps/web/src/lib/i18n/locales/ru/rox-account.ts"
severity: user-facing
source: written
---

# Show friends, requests and blocked people

[#380](https://github.com/rox-one/rox/pull/380)

## Symptom

In Settings, the Friends, Requests and Blocked tabs of Contacts were empty
after a reload unless the person was also saved in the contact book. A friend
request could not be seen or accepted, and a block could not be undone.
Starring a saved person found by search erased their note and labels. A failed
load looked like an empty list, a failed change said nothing, and **Message**
did nothing.

## Root cause

The page read only `/social/contacts`, the owner's contact book. The server
keeps friends, requests and blocks in lists of their own and leaves blocked
people out of the book, and the page never asked for those lists. The server
replaces a whole contact entry on save. The page filled the fields it was not
changing from its last copy, and a search hit has no note, labels or star, so
it saved empty values. The nickname was left out of every save.

## Fix

The page joins the four lists by account. A save reads the stored entry first
and changes only what the person changed. After an unblock the lists load
again, because the book hides a blocked person's entry. Requests can be
declined and cancelled, failures are shown, search waits for a pause in typing,
and **Message** appears only where something handles it.

## How it was found

Reading the contacts code of an earlier import, page against server.

## Prevention

The client test now answers all four lists and checks the relationship of each
person, and checks that a save keeps the stored nickname, note and labels.

## Prior art

[#377](https://github.com/rox-one/rox/pull/377): a settings save through an
endpoint that replaces every field erased what the page had not loaded.
