---
pr: 194
title: "fix(auth): finish an email-code sign-up after its passkey"
date: 2026-12-28
area: auth
crates:
  - authentication_service
paths:
  - "services/authentication_service/src/service/webauthn.rs"
  - "services/authentication_service/src/api/context.rs"
  - "services/authentication_service/src/api/login/passkey.rs"
  - "services/authentication_service/src/api/oauth/passwordless_callback.rs"
  - "services/authentication_service/src/api/registration/complete.rs"
severity: user-facing
source: written
---

# A sign-up by emailed code joined no team and counted no referral

## Symptom

A person who signed up with an emailed code and a passkey did not join the team
that takes in their email domain. The person who referred them got no credit.
Signing in again changed nothing.

## Root cause

The domain team and the referral wait for the first code, which proves the
address. When sign-up began to require a passkey, the code step stopped short of
a session for new accounts and left both for "after the passkey". Nothing ran
them there: storing a passkey activated the account and ended. The other
completion route joined the team and still dropped the referral code, because
the code lived only in the first request.

## Fix

The registration session that waits for the passkey now also holds the sign-up:
the account's id at the identity provider and the referral code. It is sealed
with the session's tokens, so the browser can neither read nor change it. Both
passkey routes run the same function as before once the session is used. Its
own claim still makes it run once per account.

Sessions issued by an older server have no such part and complete as before.
Accounts that already finished sign-up are not changed.

## How it was found

A sign-up of an invented person on a stand, followed by a look at the team's
members and the referrals in the database.

## Prevention

- The session test checks that another replica gets the sign-up back, once, and
  that a changed envelope does not open.
- Tests cover which sign-ups are held and a session from an older server.
- The stand's sign-up check covers the whole way. No unit test calls the two
  passkey routes, because they need a real authenticator's answer.

## Prior art

- [Domain auto-join at generic providers](2026-12-10-pr662-refuse-domain-auto-join-at-a-generic-email-provider.md):
  the same join, refused where a domain proves nothing. That refusal stays.
- [Cap on new email-code sign-ups](2026-12-10-pr668-cap-new-email-code-sign-ups-across-the-service.md):
  the request that creates these accounts.
