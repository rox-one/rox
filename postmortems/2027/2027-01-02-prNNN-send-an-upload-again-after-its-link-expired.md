---
pr: NNN
title: "fix(uploads): send an upload again after its link expired"
date: 2027-01-02
area: uploads
crates: []
paths:
  - "apps/web/src/lib/service-clients/service-storage/util/upload.ts"
  - "apps/web/src/lib/service-clients/service-storage/util/uploadLink.ts"
severity: user-facing
source: written
---

# fix(uploads): send an upload again after its link expired

[PR NNN](https://github.com/rox-one/rox/pull/NNN)

## Symptom

A 12 MB document upload ended with a 403 from storage after the computer went to
sleep during the transfer. Uploading the file again by hand worked.

## Root cause

A file goes to storage in one PUT with a presigned link that is accepted for 120
seconds. Storage compares the expiry with the clock once, when the request
starts, so a slow transfer that is already running is not cut off. One that
starts after the link expired is refused.

Sleep closes the connection. The browser then sending the same request again
with the old link is the explanation that fits the 403; the request itself was
not recorded. The app treated every refusal as final, removed the new document
and showed an error, although a new link was one request away.

## Fix

When a transfer fails after its link expired, with a 403 or a dropped
connection, the app creates the document again with a new link and sends the file
once more. It does so once, and not if another account signed in meanwhile. A
Word file gets a new conversion job. This covers documents sent by the browser
and by the native app.

A zipped folder is sent again only if the server, asked five seconds later,
still waits for the first one. If it did arrive and only the answer was lost, the
app follows that upload. Storage reports an arrival to the server with a delay,
so a report slower than five seconds can still add the folder twice, as sending
it again by hand does.

Giving the links a longer life was tried and dropped: storing the same folder
zip twice extracts it twice, and access to the parent folder is checked only when
the link is made.

## How it was found

One upload failed while a release was being checked by hand.

## Prevention

Tests cover the refusal, the dropped connection, a second refusal, a link that
was still valid, another status, a changed account, a Word file, the native app's
answers, and the three answers the server can give about a folder.

## Prior art

- `2026-12-09-pr477-allow-desktop-docx-uploads-and-report-upload-error-causes`:
  a failed transfer removes its new document, so the second try creates its own.
- The Slack import upload (`slack-import-upload.ts`) already renews an expired
  link instead of reusing it.
