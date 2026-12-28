---
pr: 268
title: "fix(extensions): keep the sidebar on the page while its groups reload"
date: 2026-12-28
area: extensions
crates: []
paths:
  - "apps/web/src/lib/extension-host/views/content-transform.test.tsx"
  - "apps/web/src/lib/extension-host/views/sidebar-groups.tsx"
severity: user-facing
source: written
---

# fix(extensions): keep the sidebar on the page while its groups reload

[#268](https://github.com/rox-one/rox/pull/268)

## Symptom

Each update of the conversation, agent or favorite task list took the list off
the page and drew it again, with the loading placeholder in between. It also
happened with no extension installed.

## Root cause

`ExtensionSidebarGroups` asks the extension host for groups in a resource keyed
by the list's items. The host answers asynchronously even when it has nothing
to show, and the items are a new array on every list update. The component read
the resource with `projected()`, which suspends on the first load and on every
later one. It has no boundary of its own, so the nearest one above replaced the
whole sidebar.

## Fix

The component reads the last answer only once there is one and never suspends:
nothing shows before the first answer or after an error, and the previous
groups stay while new ones load. The bulk actions are disabled during that
time, because old groups can hold rows the list no longer shows.

## How it was found

Code review of the change that added sidebar groups, then a test that held the
second answer open and saw the list leave the page.

## Prevention

The test wraps a list in a `Suspense`, holds the first and the second answer
open and checks that the placeholder never shows, the list element stays
connected and the bulk action waits. It fails with the suspending read.

## Prior art

[#1114](2026-12-11-pr1114-keep-the-scroll-position-when-a-comment-is-added.md):
a refetched resource suspended the document around the comments, and reading
`latest` kept it mounted. `latest` alone still suspends on the first load, so
optional content also has to check the resource's state.
