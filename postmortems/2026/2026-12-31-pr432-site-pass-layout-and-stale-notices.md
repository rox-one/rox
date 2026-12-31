---
pr: 432
title: "fix(marketing): correct layout, stale notices and names on the home page and guides"
date: 2026-12-31
area: "marketing"
crates:
  - "marketing"
paths:
  - "apps/marketing/seo/availability.json"
  - "apps/marketing/src/features/marketing"
  - "apps/marketing/src/features/documentation"
  - "apps/docs"
severity: user-facing
source: written
---

# fix(marketing): correct layout, stale notices and names on the home page and guides

[#432](https://github.com/rox-one/rox/pull/432).

## Symptom

- GitHub was marked as coming soon three days after it opened in the app.
- The site named a section differently from the app and the guides.
- One Russian guide was shown in English, and pictures in Russian guides had
  English text.
- English guides promised mail, calendars and imports that cannot be connected
  yet, while the Russian ones said so.
- Words broke in the middle or were clipped in the automation scene, and prices
  on the model cards stood at different heights.

## Root cause

`availability.json` is opened by hand and nothing ties it to a deploy of the
app, so an opened feature keeps its old notice. A translation whose recorded
source hash is stale falls back to English without failing the build. Notices
were added to the Russian guides only.

## Fix

The GitHub switch is open and the texts name only what the read-only connection
does. The section has one name. The translation hash is recorded, the pictures
take the language of the guide, and the English guides carry the same notices.
The layout rules are corrected at the widths where they failed.

## How it was found

A pass over the live site at 320 to 1440 px, and a comparison of every closed
switch with the running services.

## Prevention

`check:docs-translations` lists stale translations and notices that differ
between the languages. Reopening a switch still needs a person: after each app
deploy, compare `availability.json` with what the deploy opened.

## Prior art

- #348 and #190: earlier corrections of the home page layout by width.
- 228a68093b: stale translations served in English, recorded with `--accept`.
