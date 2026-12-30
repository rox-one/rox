---
pr: 397
title: "fix(web): show section tiles, Drive tags and team storage in the interface language"
date: 2026-12-30
area: web
crates: []
paths:
  - "apps/web/src/components/app/section-quick-bar/SectionQuickBar.tsx"
  - "apps/web/src/components/app/section-quick-bar/section-quick-bar.test.tsx"
  - "apps/web/src/components/app/section-quick-bar/section-quick-registry.ts"
  - "apps/web/src/features/channels-view/components/ChannelPinnedContacts.tsx"
  - "apps/web/src/features/database/components/DatabaseTemplatesStrip.tsx"
  - "apps/web/src/features/drive-view/components/DocumentTagBadges.tsx"
  - "apps/web/src/features/drive-view/components/DriveQuickActionsBar.tsx"
  - "apps/web/src/features/drive-view/components/drive-overhaul.test.tsx"
  - "apps/web/src/features/onboarding/views/team-step.tsx"
  - "apps/web/src/features/settings/Team.tsx"
  - "apps/web/src/features/settings/components/native-app-info.tsx"
  - "apps/web/src/lib/core/component/DocumentPreview.tsx"
  - "apps/web/src/lib/core/component/LexicalMarkdown/component/decorator/DocumentCard.tsx"
  - "apps/web/src/lib/i18n/locales/en.ts"
  - "apps/web/src/lib/i18n/locales/en/channel-pins.ts"
  - "apps/web/src/lib/i18n/locales/en/drive.ts"
  - "apps/web/src/lib/i18n/locales/en/entity-actions.ts"
  - "apps/web/src/lib/i18n/locales/en/settings-native-app.ts"
  - "apps/web/src/lib/i18n/locales/en/settings-team.ts"
  - "apps/web/src/lib/i18n/locales/ru.ts"
  - "apps/web/src/lib/i18n/locales/ru/channel-pins.ts"
  - "apps/web/src/lib/i18n/locales/ru/drive.ts"
  - "apps/web/src/lib/i18n/locales/ru/entity-actions.ts"
  - "apps/web/src/lib/i18n/locales/ru/settings-native-app.ts"
  - "apps/web/src/lib/i18n/locales/ru/settings-team.ts"
  - "apps/web/src/lib/i18n/locales/translated-from.json"
  - "apps/web/src/lib/queries/team/teams.ts"
severity: user-facing
source: written
---

# fix(web): show section tiles, Drive tags and team storage in the interface language

[#397](https://github.com/rox-one/rox/pull/397)

## Symptom

With the interface in English, some text stayed Russian: the quick action bar
above each section and its menu, the quick actions, tags, database templates and
pinned databases of Drive, pinned contacts in chat, the storage choices and the
address error of a team, the license row of the desktop app, and one item of the
document reference menus.

## Root cause

These parts were written with Russian literals in the components and in module
constants, past the message catalog. The menu label rule finds a literal only in
a menu item, so it does not see accessible names, placeholders, headings or
labels kept in constants. The unit tests looked the parts up by their Russian
names and so fixed the literals in place.

## Fix

The text moved to the English and Russian catalogs, and constants hold message
keys or getters. Russian text is the same as before. The license sentence is one
message with a place for its link.

The five built-in tags are stored with each person's own tags under Russian
labels. The stored data stays as it is, and a built-in tag with its original
label is translated when it is shown. A new tag with the shown name of an
existing one picks that tag instead of adding a second.

## How it was found

A search for Cyrillic literals in the web sources, after the same was fixed in
the sign-up steps. Independent review found one Russian name that had gained a
colon, which a unit test also caught.

## Prevention

Tests render the Drive parts and read every section tile in English and fail on
any Russian letter. The other parts have no such test, and no lint finds Russian
literals yet.

Known limits: sign-up, the owner panel and the example projects stay Russian.
Choosing a database template still creates an empty database, as before.

## Prior art

- [#389](https://github.com/rox-one/rox/pull/389): the sign-up steps mixed two
  languages for the same reason.
- [#103](https://github.com/rox-one/rox/pull/103): database questions, with a
  test that fails on words left in the other language.
- [#229](https://github.com/rox-one/rox/pull/229): the interface starts in
  Russian, so a test about English has to choose it.
