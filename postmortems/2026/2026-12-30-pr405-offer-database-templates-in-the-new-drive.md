---
pr: 405
title: "fix(web): offer database templates in the new Drive and say when an address is taken"
date: 2026-12-30
area: web
crates:
  - "web"
  - "databases_outbound"
paths:
  - "apps/web/src/features/auth/components/address-form.tsx"
  - "apps/web/src/features/auth/context/auth-context.tsx"
  - "apps/web/src/features/auth/primitives/email-login.test.ts"
  - "apps/web/src/features/auth/primitives/email-login.ts"
  - "apps/web/src/features/auth/queries/auth-requests.test.ts"
  - "apps/web/src/features/auth/queries/auth-requests.ts"
  - "apps/web/src/features/command/Launcher.tsx"
  - "apps/web/src/features/database/components/DatabaseTemplatesStrip.tsx"
  - "apps/web/src/features/drive-view/components/database-templates-dialog.tsx"
  - "apps/web/src/features/drive-view/context/drive-redesign-context.tsx"
  - "apps/web/src/features/drive-view/drive-redesign-create-menu.tsx"
  - "apps/web/src/features/drive-view/drive-redesign-host.ts"
  - "apps/web/src/features/drive-view/drive-view.tsx"
  - "apps/web/src/features/drive-view/tour.ts"
  - "apps/web/src/features/drive-view/views/mobile/drive-redesign-mobile.tsx"
  - "apps/web/src/lib/i18n/locales/en/create.ts"
  - "apps/web/src/lib/i18n/locales/en/drive.ts"
  - "apps/web/src/lib/i18n/locales/en/sign-in.ts"
  - "apps/web/src/lib/i18n/locales/ru/create.ts"
  - "apps/web/src/lib/i18n/locales/ru/drive.ts"
  - "apps/web/src/lib/i18n/locales/ru/sign-in.ts"
  - "apps/web/src/lib/i18n/locales/translated-from.json"
  - "crates/databases/databases/outbound/src/pg_databases_repo/test/apply_ops.rs"
  - "docs/agent-guide/databases.md"
severity: user-facing
source: written
---

# fix(web): offer database templates in the new Drive and say when an address is taken

[#405](https://github.com/rox-one/rox/pull/405)

## Symptom

- Nobody with the redesigned Drive, which is the default, could reach the
  database templates.
- Signing up with a @rox.one address that someone else holds answered only that
  the code could not be sent. An address chosen before the email step could not
  be changed from there. The form had already celebrated the address.
- The introduction to Drive stayed English in every interface language.

## Root cause

- The templates live in a component of the old Drive.
  [#398](https://github.com/rox-one/rox/pull/398) made them work and did not
  check which Drive people see.
- The service's 409 "handle is already taken" was not told apart from other
  failures, and the confirmation ran on submit instead of on success.
- The tour's texts were written as literals and missed when the others moved to
  the catalog.

## Fix

- The create menu of the new Drive, on desktop and phone, has "Database from a
  template", which opens the four templates. A notice shows while the fields are
  added.
- A taken address has its own message and opens the step where it can be changed.
  The confetti and the notice come after the code was sent.
- The tour reads its texts from the catalog, in English and Russian.

## How it was found

Opening the built site in a browser with made-up server answers, after the unit
tests of #398 had passed. The taken address was found by reading
[#22](https://github.com/rox-one/rox/pull/22) in full.

## Prevention

Tests cover the taken address in the request and in the form, and the batch a
template sends, on a real database. No test opens the templates from the menu;
that was tried by hand in a browser.

## Prior art

- [#398](https://github.com/rox-one/rox/pull/398): the templates' fields.
- [#386](https://github.com/rox-one/rox/pull/386): the same 409 for team
  addresses got its own message.
- [#277](https://github.com/id-2/0-macro/pull/277): quick actions that did
  nothing.
