---
pr: 389
title: "fix(onboarding): show the sign-up steps in one language"
date: 2026-12-30
area: "onboarding"
crates:
  - "web"
paths:
  - "apps/web/src/features/onboarding/components/controls.tsx"
  - "apps/web/src/features/onboarding/components/desktop-handoff.tsx"
  - "apps/web/src/features/onboarding/components/routine-suggestion-row.tsx"
  - "apps/web/src/features/onboarding/components/team-panels.tsx"
  - "apps/web/src/features/onboarding/components/team-setup.tsx"
  - "apps/web/src/features/onboarding/components/tool-tile.tsx"
  - "apps/web/src/features/onboarding/core/routine-suggestions.ts"
  - "apps/web/src/features/onboarding/views/onboarding-flow-view.test.tsx"
  - "apps/web/src/features/onboarding/views/tools-step.test.tsx"
  - "apps/web/src/lib/core/component/AI/component/AIChatEmptyState.tsx"
  - "apps/web/src/lib/i18n/locales/en.ts"
  - "apps/web/src/lib/i18n/locales/en/onboarding-steps.ts"
  - "apps/web/src/lib/i18n/locales/en/settings-agents.ts"
  - "apps/web/src/lib/i18n/locales/ru.ts"
  - "apps/web/src/lib/i18n/locales/ru/onboarding-steps.ts"
  - "apps/web/src/lib/i18n/locales/ru/settings-agents.ts"
  - "apps/web/src/lib/i18n/locales/translated-from.json"
  - "apps/web/tests/ui/onboarding/onboarding.browser.e2e.ts"
  - "apps/web/tests/ui/onboarding/routines.browser.e2e.ts"
  - "apps/web/tests/ui/onboarding/tools-layout.browser.e2e.ts"
severity: user-facing
source: written
---

# fix(onboarding): show the sign-up steps in one language

[#389](https://github.com/rox-one/rox/pull/389).

## Symptom

A new person sees the sign-up in Russian, the default language, with English
parts: a team invitation, a failed team load, the state of each connected tool,
a suggested routine's settings and the last screen on a phone. The label of an
invite field was "Коллегу 1 email". The window that connects an AI client to
Rox had a Russian heading above English instructions, in every language.

## Root cause

The steps were translated by replacing literals in the components, not by
moving them to the language files. Texts that needed a tool, an invitation or
a failure to appear were missed, and nothing listed them. The field label was
put together from a word in the wrong case and the word "email".

## Fix

- The texts of these components come from the new `onboardingSteps` group, in
  English and Russian. The invitation count is one plural message.
- The AI client window uses the `settingsAgents` texts.
- The unit tests read the names from the language files; the browser suite
  looks for the Russian ones, which it renders.

## How it was found

A code review of merged pull requests.

## Prevention

`.agents/rules/web/i18n.md` asks for `t()` and for a surface to be translated
whole or not at all. Other sign-up steps still hold Russian literals, so with
English chosen they stay Russian.

## Prior art

[#1270](https://github.com/macro-inc/macro/pull/1270) moved leftover labels of
the agents view the same way.
[#229](https://github.com/rox-one/rox/pull/229) covers browser tests that
expected another language than the one the app starts in.
