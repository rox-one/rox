---
pr: 276
title: "fix(extensions): finish markdown and send field values in sandboxed views"
date: 2026-12-28
area: extensions
crates: []
paths:
  - "apps/web/src/lib/extension-host/sandbox/declarative-view.tsx"
  - "apps/web/src/lib/extension-host/sandbox/worker-adapter.test.tsx"
  - "apps/web/src/lib/extension-host/sandbox/worker-adapter.ts"
severity: user-facing
source: written
---

# fix(extensions): finish markdown and send field values in sandboxed views

[#276](https://github.com/rox-one/rox/pull/276)

## Symptom

Text from a sandboxed extension with a line such as `#tag` or `#### Notes` froze
the whole tab. Inputs, selects, toggles and sliders of such an extension ran
their action, but the extension did not learn which field changed or to what.

## Root cause

The markdown parser tries each kind of block and falls back to a paragraph. The
paragraph loop stops at every line that starts with `#`, also the first one,
while only one to three `#` and a space open a heading. Such a line belonged to
no block, so the parser stayed on it forever. The parser runs on the page, not
in the worker, so the worker's time limit does not apply.

The view reports `fieldId` and `value` with an action and the SDK type has
both, but the host built the worker's message field by field and left them out.

## Fix

A paragraph always takes its first line, so every pass moves on. The link
pattern no longer rescans long runs of brackets, which took seconds for a view
full of them, and a code fence that closes on its own line stays text instead of
vanishing. The host passes `fieldId` and `value` to the worker.

## How it was found

Code review of the change that added the sandbox.

## Prevention

A test renders lines that only look like headings or code. The sandbox lifecycle test
flips a toggle and checks what the worker's handler receives.

## Prior art

[#199](2026-12-28-pr199-answer-refused-extension-actions.md): the host dropped
the object of `ui.open` in the same way. A field in the SDK's contract needs a
test that follows it to the other side.
