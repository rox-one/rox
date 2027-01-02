---
pr: NNN
title: "fix(storage): correct what a trial of R2 showed"
date: 2027-01-02
area: "self-hosted storage"
crates: []
paths:
  - "infra/self-hosted/storage_edge.mjs"
  - "infra/self-hosted/storage_edge.wrangler.jsonc"
  - "infra/self-hosted/storage_events.py"
severity: internal
source: written
---

# fix(storage): correct what a trial of R2 showed

[#NNN](https://github.com/rox-one/rox/pull/NNN).

## Symptom

Nobody was affected: no stack keeps its files in R2 yet. A trial with generated
files showed three faults.

- A download that went on with `If-Range` naming an older version got a part of
  the new one, so the two would be joined into a broken file.
- An upload message that `storage_events.py` could not read was confirmed without
  a word. The queue forgot it, and the document would never be finalized.
- A new Worker gets request logs turned on, and a request's address here is a
  signed link, which is a credential.

## Root cause

R2's binding takes `Range` and the `If-*` conditions from a request's headers but
ignores `If-Range`; the Worker relied on it for all of them. The reader of the
queue had one answer, nothing, for both "not an upload" and "not understood". The
Worker's settings did not mention logs, so the account's default decided.

## Fix

The Worker compares `If-Range` with the stored version and sends the whole file
when they differ. An unreadable message is reported and left unconfirmed, without
slowing down the uploads behind it, and a message in plain text is read as well
as one in base64. Request logs are off in the Worker's settings. The guide says
where to create the buckets and how R2 treats a checksum in a link.

## How it was found

Requests to a real bucket, queue and Worker made for the trial.

## Prevention

`storage_edge.test.mjs`: a download goes on only while the file is the same.
`test_storage_events.py`: an unreadable message is kept and holds nothing up.

## Prior art

- #164: self-hosted storage links and events, the webhook this queue replaces.
