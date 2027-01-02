---
pr: 493
title: "fix(soup): load lists that failed while the page opened in an outage"
date: 2027-01-02
area: soup
crates:
  - web
paths:
  - "apps/web/src/lib/service-clients/service-storage/graphql-soup-websocket.test.ts"
  - "apps/web/src/lib/service-clients/service-storage/graphql-soup-websocket.ts"
severity: user-facing
source: written
---

# Load lists that failed while the page opened in an outage

[#493](https://github.com/rox-one/rox/pull/493)

## Symptom

A page opened or reloaded while the document service restarted kept "Failed to
load" on the task list after the service was back, until the person pressed retry
or left the section. Channels recovered by themselves.

## Root cause

A failed list is read again only when the live updates socket reconnects, and the
code took "reconnects" to mean the second connection of the page. A page loaded
during the outage makes its first connection after it, so its failed reads were
never repeated. The two attempts of the HTTP read end within about a second.

## Fix

The subscription lifecycle remembers that the socket closed or that an attempt to
open it failed. The next connection reads the mounted lists and mail again, the
first one included. A page that connects at once reads nothing extra.

## How it was found

Rehearsing the replacement of the service on a stand: tabs opened before the
outage recovered every time, pages loaded during it never did.

## Prevention

A test connects for the first time after refused attempts and expects one read. A
mock server without a working socket hides this path, in both directions: lists
then never recover, whatever the code does.

## Prior art

- `55544730a8` (`fix(soup): read mounted queries again after a socket break`)
  added the read after a reconnect, and named the first connection as one that
  misses nothing.
- `d4cf874613` (`fix(email): show mail that arrived while realtime updates were
  down`) did the same for mail lists.
