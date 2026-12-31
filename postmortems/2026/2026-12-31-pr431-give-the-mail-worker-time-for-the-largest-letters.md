---
pr: 431
title: "fix(email): give the mail worker time to hand over the largest letters"
date: 2026-12-31
area: "email"
crates:
  - "mail_edge_service"
paths:
  - "services/mail_edge_service/src/deliver.ts"
  - "services/mail_edge_service/test/worker.test.ts"
severity: internal
source: written
---

# fix(email): give the mail worker time to hand over the largest letters

[#431](https://github.com/rox-one/rox/pull/431).

## Symptom

The mail service needed about 25 seconds to take a test letter of 25 MB, the
largest size accepted. The worker that hands letters over waits 20 seconds, so
such a letter would have been retried without success. No real letter was lost.

## Root cause

`ATTEMPT_TIMEOUT_MS` was a guess, never compared with the time of the largest
letter. After the limit the worker sent the whole letter once more at once, so
the slowest letters also caused the most repeated work.

## Fix

The limit is 100 seconds, below the 125 seconds after which Cloudflare's proxy
gives up on the service. A timeout is no longer repeated at once: the worker
reports a temporary failure and the sender tries again later. Other failures
still get their second attempt.

## How it was found

A signed test letter of 25 MB sent directly to the mail service.

## Prevention

Tests check that the limit has room for the largest letter and stays below the
proxy's, and that a timeout causes one request only.

## Prior art

- `2026-12-13-pr1343-ask-the-harness-for-a-due-date-again-when-the-first-ask-gets-no-answer.md`: set limits from measured time and fit them inside the caller's.
- `2026-12-14-pr1521-wait-long-enough-for-a-person-s-first-flag-read.md`: a client limit shorter than a real answer.
- `2026-12-13-pr1394-recover-from-outlook-calendar-view-timeouts.md`: repeating the same slow request does not help.
