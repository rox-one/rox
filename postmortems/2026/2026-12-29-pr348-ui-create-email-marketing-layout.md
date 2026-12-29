---
pr: 348
title: "fix(ui): fix Create label clipping, email field insets, and mobile cards"
date: 2026-12-29
area: "ui"
crates:
  - "web"
  - "marketing"
paths:
  - "apps/web/src/components/app/sidebar-next/nav-button.tsx"
  - "apps/web/src/features/mail-import/components/mail-source-step.tsx"
  - "apps/web/tests/functional/app-navigation.spec.ts"
  - "apps/web/tests/functional/settings-navigation.spec.ts"
  - "apps/marketing/scripts/verifyHomepage.ts"
  - "apps/marketing/scripts/verifyProductPages.ts"
  - "apps/marketing/src/features/marketing/components/scenes/scenes.css"
severity: user-facing
source: written
---

# fix(ui): fix Create label clipping, email field insets, and mobile cards

[#348](https://github.com/rox-one/rox/pull/348).

## Symptom

1. The global top-bar Create button risked truncating localized labels (such as Russian `Создать` clipping to `Соз…`).
2. On the Email settings Accounts tab, the mail import source fields (`Mailbox address`, server summary, `Labels` textarea, and generated commands) sat flush against the `SettingsCard` border with no horizontal padding, and the textarea allowed unconstrained horizontal resizing.
3. The `apps/marketing` build failed `verifyHomepage` on `390×844` light, reporting all 15 homepage module cards as narrower than the screen; after clearing that check, the mobile Chat scene's thread overlay blocked clicks on the last reaction button, and `verifyProductPages` failed expecting a `480` heading weight.

## Root cause

1. `NavButtonContent` applied `truncate min-w-0 max-w-[10rem]` to all top-bar captions, including named top-bar action pills (`props.named`).
2. `SettingsCard` nested inside `SettingsSection` uses `-mx-4 overflow-hidden` so direct children own their `px-4` horizontal inset (as `SettingsRow` does). `MailSourceStep` used `py-3` on its fields container and `pb-3` on its generated commands block without `px-4`, and omitted `resize-y py-2` on its `settings-input` textarea.
3. Adding `border: 1px solid var(--rx-line)` to `.rx-tile` made each full-width `350 px` card's `clientWidth` (`348 px`, excluding borders) 2 px smaller than `grid.clientWidth` (`350 px`), tripping `verifyHomepage.ts`'s `card.clientWidth < grid.clientWidth` check. In `scenes.css`, `.rs-chat .rs-thread` used `position: absolute; bottom: 8px` under `@container (max-width: 760px)`, overlapping the bottom message's reaction button on phones. `verifyProductPages.ts` still asserted `font-weight: 480` after `--rx-heading` changed to `300`.

## Fix

1. Render named top-bar action captions (`props.named`) with `shrink-0 whitespace-nowrap` in `nav-button.tsx` so full localized labels never clip with ellipses.
2. Add `px-4` to `MailSourceStep`'s fields wrapper, `px-4 py-3` to its generated commands wrapper, `max-w-full`/`min-w-0` guards on flex labels/inputs, and `h-auto resize-y py-2` on the textarea.
3. Measure border-box width (`getBoundingClientRect().width < grid.clientWidth - 0.5`) in `verifyHomepage.ts`, stack `.rs-chat .rs-thread` in grid flow (`grid-template-rows: auto 1fr auto; position: relative; width: 100%`) on narrow containers in `scenes.css`, and update `verifyProductPages.ts` to expect `font-weight: 300`.

## How it was found

Issue reports (#315, #316) and running the `apps/marketing` prerender build (`verifyHomepage` / `verifyProductPages`) locally in Chromium.

## Prevention

Added Playwright browser regression tests in `apps/web/tests/functional/app-navigation.spec.ts` (verifying unclipped `Создать`/`Create` captions, hover/focus stability, dark/light themes, and narrow viewports) and `apps/web/tests/functional/settings-navigation.spec.ts` (verifying `MailSourceStep` horizontal card padding, vertical textarea resize, and zero overflow at `1280 px` and `390 px`). `apps/marketing` builds now enforce mobile card border-box widths, Chat scene reaction reachability, and Inter Light heading weight on every build.

## Prior art

- #190 (`postmortems/2026/2026-12-28-pr190-keep-home-page-cards-full-width-on-phones.md`): added the `390 px` mobile card width guard in `apps/marketing/scripts/verifyHomepage.ts` using `card.clientWidth < grid.clientWidth` before `.rx-tile` gained a `1 px` border.
