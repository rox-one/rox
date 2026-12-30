---
pr: 382
title: "fix(kb): replace a Knowledge Base Inbox whose folder is in the trash"
date: 2026-12-30
area: kb
crates:
  - "kb_outbound"
paths:
  - ".sqlx/query-0890e0fb94259766b4e9df930b97de0f6ddee3ddbf925e6980217b8d79777fbf.json"
  - ".sqlx/query-1b389808697e37ee29bf79b7493b5b58a75b22f0b8064fab4a7329f7d251438b.json"
  - ".sqlx/query-2012016a281a5433f98878ac16540cb31f4b28e2cd8f829ca1ed0cdc845ebe59.json"
  - ".sqlx/query-4e50c904a9161eee87cc9f0dfc651960e8f5f8a853e20d9c528bd044db98d3e7.json"
  - ".sqlx/query-8c07de946eea10f06b435ae501a7f272ad904c33af3f2bd03d9c3cbaa16c155e.json"
  - ".sqlx/query-e67ede5bf97af68f3310a7988c3f7c10bdcdf734200031ef0cf32fa3bc20d5d0.json"
  - "crates/documents/kb/AGENTS.md"
  - "crates/documents/kb/outbound/src/pg_kb_repo/access.rs"
  - "crates/documents/kb/outbound/src/pg_kb_repo/test.rs"
severity: user-facing
source: written
---

# Replace a Knowledge Base Inbox whose folder is in the trash

[#382](https://github.com/rox-one/rox/pull/382)

## Symptom

After a person moved the Inbox folder to the trash in Drive, adding anything to
the Knowledge Base from the app answered 404. A capture without a named
database went into the trashed folder. Erasing that folder also removed the
extracted text and search entries of records that were never in the trash.

## Root cause

The default Inbox is a row in `kb_databases` that points at an ordinary folder,
and Drive lets a person trash it like any other. `ensure_default_inbox_tx`
looked only at the row's own `deleted_at`, which nothing sets when the folder
is trashed, so it kept returning the trashed Inbox. The foreign keys then
delete the row and every `kb_record_meta` under it with the folder.

## Fix

An Inbox whose folder is in the trash loses the default flag, and a new one
takes its place on the next visit or capture. Records that are not in the trash
themselves move to the new Inbox, without the access they got from the old
folder. Groups and rules stay with the old folder, so restoring it brings them
back as an ordinary database.

## How it was found

Reading an earlier bulk import against the folder code. The database review
found that the first version left restored records, inherited access and group
memberships behind.

## Prevention

A test trashes the Inbox, captures and restores records, erases the folder and
checks that every live record is still there and that nobody else can see it.

## Prior art

[PR 859](2026-12-11-pr859-take-a-purged-record-s-pipeline-entries-values-favorites-and-notifications-with-it.md):
erasing a record and the rows tied to it are decided in different places.
