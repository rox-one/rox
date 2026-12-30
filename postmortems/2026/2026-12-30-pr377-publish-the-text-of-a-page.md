---
pr: 377
title: "fix(publishing): publish the text of a page and keep it when its settings change"
date: 2026-12-30
area: publishing
crates:
  - "channels_core"
  - "channels_outbound"
  - "authentication_service"
  - "web"
paths:
  - "apps/web/src/features/published-page/PublishedPageView.test.tsx"
  - "apps/web/src/features/published-page/PublishedPageView.tsx"
  - "apps/web/src/features/settings/rox-account/PublishedPagesSettings.tsx"
  - "apps/web/src/lib/core/component/TopBar/PublishPageSection.tsx"
  - "apps/web/src/lib/core/component/TopBar/ShareButton.test.tsx"
  - "apps/web/src/lib/i18n/locales/en/rox-account.ts"
  - "apps/web/src/lib/i18n/locales/ru/rox-account.ts"
  - "apps/web/src/lib/service-clients/service-storage/client.ts"
  - "crates/comms/channels/core/src/public_profiles.rs"
  - "crates/comms/channels/outbound/src/public_profiles.rs"
  - "crates/comms/channels/outbound/src/public_profiles/test.rs"
  - "packages/lexical-core/tests/mentions.test.ts"
  - "packages/lexical-core/utils/mentions.ts"
  - "packages/lexical-core/utils/parsers.ts"
  - "services/authentication_service/src/api.rs"
severity: user-facing
source: written
---

# Publish the text of a page

[#377](https://github.com/rox-one/rox/pull/377)

## Symptom

A page published to the web showed its title and "published without a text
preview", never the document's text. Renaming an unpublished page, or switching
whether it is listed on the profile, made it public again. Checking a verified
custom domain while DNS did not answer marked it failed and took its pages
offline. Publishing a page without a document at an address it already had
answered 500.

## Root cause

- The server stores and serves a text copy, but no client ever sent one, and
  the field is optional, so nothing failed.
- The settings page saves through the publish endpoint, which replaced every
  field and always cleared `unpublished_at`.
- The DNS lookup returned `false` for a timeout and for a missing record alike.
- `entity_id` was read as a non-null column.

## Fix

- The publish dialog reads the document's current text and sends it without the
  email addresses behind mentions and links, internal ids, pictures and quoted
  mail. Addresses typed as plain text stay. If the text can't be read, nothing
  is published. The page draws bold, code and web links.
- An omitted `contentSnapshot` keeps the stored copy, an empty one clears it.
  `pageId` saves one page's settings, a new address included, without changing
  whether it is public. Before, renaming a page without a document made a copy.
- A lookup without an answer changes nothing and asks to try again.

## How it was found

Reading the merged publishing code. The null column was found by the new
database test.

## Prevention

A database test covers settings saved on a live and an unpublished page, with
and without a document. The service test covers a DNS outage, and the dialog
test checks the text it sends.

## Prior art

- [#1231](https://github.com/macro-inc/macro-internal/pull/1231) and
  [#1310](https://github.com/macro-inc/macro-internal/pull/1310): a failed read
  treated as a definite "no".
