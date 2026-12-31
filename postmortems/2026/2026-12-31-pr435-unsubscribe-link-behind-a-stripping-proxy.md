---
pr: 435
title: "fix(notifications): keep unsubscribe links working and cap email per day"
date: 2026-12-31
area: notifications
crates:
  - "notification_core"
  - "notification_inbound"
paths:
  - "crates/notifications/notification/core/src/models/signing.rs"
  - "crates/notifications/notification/inbound/src/http/preferences.rs"
  - "crates/notifications/notification/core/src/service/egress.rs"
severity: user-facing
source: written
---

# Accept unsubscribe links behind a stripping proxy

[#435](https://github.com/rox-one/rox/pull/435)

## Symptom

Every unsubscribe link in a notification email would answer 400 on a deployment
whose proxy cuts `/notification` off the path. Found before email was switched on.

On the first start of the retry schedule from #408 two queued letters were dropped at
once, after about 2000 receives each.

## Root cause

- The signature covers the whole public address. The handler rebuilt it from the
  `Host` header and the path the service received, which lacks the prefix there.
- The Caddyfile in the repository passes the path whole, so tests and the local
  stack never saw the other form.
- The schedule read the queue's receive count as the number of tries. Letters queued
  under the old program, or not tried at all, had already spent it.

## Fix

When the received path does not verify and lacks the path of
`NotificationServiceUrl`, the handler puts it back and verifies again. The
signature still decides.

Only a letter's age ends it now. The receive count picks the wait.

## How it was found

Sending a request without the prefix by mistake on a local stand, then comparing
the live proxy's rules with the repository's. The dropped letters showed in the
service's log.

## Prevention

A handler test sends a link whole, stripped, forged, and to another host. A delivery
test fails a letter with thousands of receives and expects it to wait.

## Prior art

- [#408](https://github.com/rox-one/rox/pull/408): made the links public
  addresses. Its stand check used an address without a prefix.
- [#410](https://github.com/rox-one/rox/pull/410): the opt-outs these links set.
