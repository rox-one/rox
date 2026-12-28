---
pr: 200
title: "fix(storage): serve chat images from self-hosted storage"
date: 2026-12-28
area: "storage"
crates:
  - "xtask_local"
paths:
  - "docs/guides/production-rox-one.md"
  - "infra/self-hosted/AGENTS.md"
  - "infra/self-hosted/static-files-policy.json"
  - "infra/self-hosted/storage-routes.caddy"
  - "infra/self-hosted/test_static_files_policy.py"
  - "tooling/xtask/crates/xtask_local/src/local/localstack.rs"
  - "tooling/xtask/crates/xtask_local/src/local/resources.rs"
severity: user-facing
source: written
---

# fix(storage): serve chat images from self-hosted storage

[#200](https://github.com/rox-one/rox/pull/200).

## Symptom

On a self-hosted stack a chat image stayed an empty grey box. The upload had
succeeded and the object was in the storage, but every read of
`/static-file/file/<id>` was a 403 with an XML error. Profile pictures, voice
memos and GIFs use the same path.

## Root cause

Static files are read by an unguessable id with no signature, as from the CDN.
An [earlier fix](https://github.com/id-2/0-macro/pull/164) gave the storage a
key pair, which ended anonymous reads, and moved only `/local-storage` to signed
links. `/static-file` kept sending unsigned reads
to a storage that now refuses them. Local stacks got the same key pair.

## Fix

A bucket policy lets anyone read one object under `static-file-storage/file/`,
and nothing else: no listing, no write, no other bucket. The proxy route accepts
only GET and HEAD of one id, and drops cookies and the query. It also sandboxes
the answer: the uploader chooses the bytes, and without that an uploaded page
would run on the app's origin. `/local-storage` now sends the storage only
links with `X-Amz-Credential`: the storage treats a link with just `X-Amz-Signature` as
unsigned, so the policy would have served it there without the sandbox.
A signed link had the same weakness while it lasted, so the route now opens only
common passive media, a shorter list than the CDN's, and makes any other type a
sandboxed download.
`xtask_local` applies the policy to local stacks.

## How it was found

A user report. The browser's answer for the image was the storage's own
`AccessDenied`, and the same storage version with a key pair and no policy
gave an identical one.

## Prevention

`test_static_files_policy.py` fails if the policy allows more than reading one
file, if a link without a credential reaches the storage, or if a type the CDN
does not show inline opens from a signed link. The production
guide's check after a storage change now includes a chat image seen by the other
member. No test reads an image through the proxy and a
real storage: the repository checks run neither.

## Prior art

- [2026-12-21, sign self-hosted file links](2026-12-21-pr164-self-hosted-storage-links-and-events.md):
  closed anonymous access and signed document links; it missed static files.
- [2026-12-11, serve stored files as sandboxed downloads](2026-12-11-pr986-serve-stored-files-as-sandboxed-downloads.md):
  the same reason for the sandbox headers here.
