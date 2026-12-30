---
pr: 385
title: "fix(kb): keep a local folder with the account that added it"
date: 2026-12-30
area: kb
crates:
  - "web"
paths:
  - "apps/web/src/features/kb/components/KbDialogs.tsx"
  - "apps/web/src/features/kb/components/KbFeatures.test.tsx"
  - "apps/web/src/features/kb/components/KbInspectorPane.tsx"
  - "apps/web/src/features/kb/components/KbLocalFolders.tsx"
  - "apps/web/src/features/kb/components/KbNavigationTree.tsx"
  - "apps/web/src/features/kb/components/KbSmartRulesManager.tsx"
  - "apps/web/src/features/kb/core/local-folder-sync.test.ts"
  - "apps/web/src/features/kb/core/local-folder-sync.ts"
  - "apps/web/src/lib/tauri/kb-local-index.test.ts"
  - "apps/web/src/lib/tauri/kb-local-index.ts"
  - "docs/agent-guide/kb.md"
severity: user-facing
source: written
---

# Keep a local folder with the account that added it

[#385](https://github.com/rox-one/rox/pull/385)

## Symptom

- A second account that signed in on the same computer saw the first account's
  local folders, and changed or new files in them were saved to its own
  Knowledge Base.
- One file the server refused stopped the sync of every file after it, each
  time.
- Removing a team tag from a record did nothing and said nothing.
- The Smart Rule form was emptied when saving the rule failed, and a failed
  load of the rules read as "no rules".

## Root cause

- The desktop app registers folders for the computer. The web code stored the
  folder's target and its record ids in `localStorage` under the folder id
  alone, and synced every registered folder into whichever account was signed
  in.
- The sync loop let the first rejected request end the run, and files are
  always listed in the same order.
- Removal sent the scope chosen for new tags, `user` by default. The server
  looks in both tag sets only when the scope is left out.
- The dialog caught the error and showed a toast, so the form saw a success.

## Fix

- Storage keys carry the account id. Only folders the account added are listed
  and synced. The desktop app stops watching a folder when no account has it.
- An entry saved before this goes to the account that owns most of its records.
  Each account keeps the records it can open, so files are not saved twice.
- A failed file is reported at the end and tried again next time. The run stops
  after 20 failures in a row. Record ids are stored during the run.
- Tag removal sends no scope.
- The form catches the failure itself, keeps its input and shows the error. The
  list offers a retry.

## How it was found

Reading the merged Knowledge Base change. Two independent reviews of
the fix found that an old entry could go to an account that only had access to
a record, that its files could be saved twice, and that an empty folder
disappeared from the list.

## Prevention

- Tests sync one folder with two accounts, split an old entry, refuse one file
  of several, and fail to save a rule.
- State the web app keeps for a native feature is keyed by account, because
  native registrations outlive a sign-out.

## Prior art

- [#123](https://github.com/rox-one/rox/pull/123): unsent edits stored without
  an account were sent by the next one.
- [#99](https://github.com/rox-one/rox/pull/99): the same folder sync removed
  records when a folder was unavailable.
- [#107](https://github.com/rox-one/rox/pull/107): one failing record stopped a
  rule for all the others.
