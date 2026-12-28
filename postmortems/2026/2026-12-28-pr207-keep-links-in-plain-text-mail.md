---
pr: 207
title: "fix(ses): keep link addresses in the plain text part of mail"
date: 2026-12-28
area: ses
crates:
  - "ses_client"
paths:
  - "crates/aws/ses_client/src/send_email_smtp.rs"
severity: user-facing
source: written
---

# Keep link addresses in the plain text part of mail

[#207](https://github.com/rox-one/rox/pull/207)

## Symptom

- A reader that shows plain text got service mail without any address: an email
  confirmation or an invitation asked to follow a link that was not there.
- HTML codes such as `&amp;` and `&quot;` showed as typed.

## Root cause

`html_to_plain_text` makes the text part of mail sent over SMTP. It kept only
the characters between tags, so the address in a link's `href` was dropped with
the tag, and nothing decoded the codes.

## Fix

A web link keeps its address after its text, unless its text is the address or
it only holds a picture. Codes are decoded once, after the tags are gone, so a
decoded `<` is not read as a tag.

## How it was found

Reading the merged converter against the letters that use it.

## Prevention

Tests cover a link with codes in its address, a link whose text is its address,
a mail address, a picture link and codes that spell a tag.

## Prior art

- [#619](https://github.com/macro-inc/macro-internal/pull/619): company names
  showed HTML codes; also one decoding pass.
- `email_utils`' `compute_body_parsed` keeps link addresses for received mail.
