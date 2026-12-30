---
pr: 398
title: "fix(drive): create the fields of the chosen database template"
date: 2026-12-30
area: web
crates:
  - "web"
paths:
  - "apps/web/src/features/command/Launcher.tsx"
  - "apps/web/src/features/database/components/DatabaseTemplatesStrip.tsx"
  - "apps/web/src/features/drive-view/components/drive-overhaul.test.tsx"
  - "apps/web/src/features/drive-view/views/drive-workspace.tsx"
  - "apps/web/src/lib/i18n/locales/en/create.ts"
  - "apps/web/src/lib/i18n/locales/en/drive.ts"
  - "apps/web/src/lib/i18n/locales/ru/create.ts"
  - "apps/web/src/lib/i18n/locales/ru/drive.ts"
  - "apps/web/src/lib/i18n/locales/translated-from.json"
  - "apps/web/src/lib/queries/storage/databases.test.ts"
  - "apps/web/src/lib/queries/storage/databases.ts"
severity: user-facing
source: written
---

# fix(drive): create the fields of the chosen database template

[#398](https://github.com/rox-one/rox/pull/398)

## Symptom

Drive offers four database templates and lists the fields of each. Choosing any
of them created the same empty "Untitled database" with one Name column.

## Root cause

The view that shows the templates received the chosen one and dropped it: its
handler called the action of the plain "New database" button. The templates held
only labels to show, no column types, and the create action had no way to take
fields. The unit test checked that the card reports its template, and nothing
followed that value further.

## Fix

A template now describes its columns with types and choices. The create action
takes them: it creates the database under the template's name, then renames the
first column and adds the others in one batch. Names are in the interface
language of the person who creates it.

If the batch fails, the database that was already created opens with a message
that its fields may be missing.

## How it was found

Reading the Drive components while moving their Russian text to the catalog
([#397](https://github.com/rox-one/rox/pull/397)).

## Prevention

The strip's handler is required now. Tests check that every template gives
columns the service accepts, that one batch renames and creates them, and that a
refused batch still answers the created database. The click through to the opened
database was not tried in a browser or against a running server.

Known limits: creation and columns are two requests, so a failure between them
leaves a database with only its first column. Nothing shows progress while the
fields are being added.

## Prior art

- [#277](https://github.com/id-2/0-macro/pull/277): quick actions that did
  nothing, with the lesson to require the handler by type.
- [#199](https://github.com/rox-one/rox/pull/199): a chosen value was dropped on
  its way to the action.
