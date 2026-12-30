---
pr: 410
title: "fix(notifications): stop email its recipient turned off"
date: 2026-12-30
area: notifications
crates:
  - "notification_core"
  - "notification_outbound"
paths:
  - "crates/notifications/notification/core/src/service/egress.rs"
  - "crates/notifications/notification/outbound/src/repository.rs"
severity: user-facing
source: written
---

# Stop email its recipient turned off

[#410](https://github.com/rox-one/rox/pull/410)

## Symptom

- After an address-wide unsubscribe every notification email kept coming.
- After the unsubscribe link in a letter, one already queued still arrived, up
  to 20 hours later.

## Root cause

- `notification_email_unsubscribe` had a writer and no reader. Its tests
  checked only that the row is stored.
- Turned-off types were checked before queueing. #408 made refused letters wait
  in the queue for hours, which widened the gap.

## Fix

The egress service asks for both opt-outs right before sending and drops the
letter. When they can't be read it tries again later.

## How it was found

Reading every use of the table while changing how addresses are stored, then
sending letters to unsubscribed addresses on a local stack.

## Prevention

- A test unsubscribes through the opt-out repository and reads it back through
  the delivery repository.
- Tests cover a letter turned off while queued, security notices, and a failed
  and a slow check.

## Prior art

- [#408](https://github.com/rox-one/rox/pull/408): introduced the long retries.
  Its stand check covered only the next digest after the link was used.
