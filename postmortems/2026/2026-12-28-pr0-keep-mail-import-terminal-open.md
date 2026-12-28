---
pr: 0
title: "fix(mail): keep the terminal open when an import command fails"
date: 2026-12-28
area: mail-import
crates: []
paths:
  - "apps/web/src/features/mail-import/core/mail-import-source.ts"
severity: user-facing
source: written
---

# Keep the terminal open when an import command fails

## Symptom

- The commands the import screen offers for Gmail, Outlook and IMAP closed the
  terminal window at the first failure, and the reason went with it.
- A catch-up that finds nothing new ends that way too, so the `nothing_new`
  answer the screen explains was never seen.

## Root cause

The block started with `set -e`. In a script that stops the script. The block is
pasted into an open terminal, where it stops the login shell itself.

## Fix

The block runs in a subshell, `(set -e` to `)`. A failure still skips the
commands after it, and the window stays open with the message.

## How to avoid it next time

Commands shown for pasting are tried in an interactive shell with a failing
line, not only read as a script.

## Prior art

None found in `postmortems/` for pasted commands. The commands came with the
source step of the import wizard.
