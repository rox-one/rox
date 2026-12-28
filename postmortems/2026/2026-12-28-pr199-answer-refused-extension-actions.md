---
pr: 199
title: "fix(extensions): say why an extension action was refused and keep its panel's object"
date: 2026-12-28
area: extensions
crates: []
paths:
  - "apps/web/src/lib/extension-host/primitives/host.ts"
  - "apps/web/src/lib/extension-host/extension-host.tsx"
  - "apps/web/src/lib/extension-host/call-error-text.ts"
  - "apps/web/src/lib/extension-host/core/panel-target.ts"
  - "apps/web/src/lib/extension-host/views/extension-view-pane.tsx"
severity: user-facing
source: written
---

# Say why an extension action was refused and keep its panel's object

[#199](https://github.com/rox-one/rox/pull/199)

## Symptom

- A menu action whose host call was refused did nothing on screen. After five
  tries in a minute the whole extension was gone until a reload.
- A button that opens an extension's panel on a task opened the panel empty.
- Panels that do report a failure showed the bare code
  (`capability_unavailable`).

## Root cause

- `runHandler` charged every throw to the package's error budget. A refused
  call (`permission_denied`, `capability_unavailable`) rejects like a crash, so
  a correct refusal counted as a fault, and nothing told the person.
- `Host.ui.open(panel, target)` is in the SDK, but the host dropped `target`
  before the panel opener, and the route of a panel had no place for it.
- Packages put the caught error's message, which is its code, into their text.

## Fix

- A command or object action a person ran shows why it failed: the package's own
  `error_<code>` message, else the host's words for the code. A refusal there
  leaves the budget alone. A throw or timeout still counts, and so does a
  refusal in handlers that run by themselves, such as event handlers.
- The target goes through the opener to the panel. Its type and id are the
  route's `target` search, so a reload and Back keep it. `ui.open` without a
  target clears the one an open panel had. The title is user
  content and stays in the history entry.
- A `reason` that is a known code is put in words where package messages are
  translated, so no package had to change.

## Prior art

- #109: the error budget and how a suspended package comes back.
- #121: a refused permission is a normal answer to a host call.
- #37: a pane keeps a query key only inside a namespace its route declares.
- #33: a refused team setting is explained in a toast.

## Lesson

An API that rejects both for "no" and for "broken" needs the caller to tell them
apart before it punishes anyone. A parameter in a public contract needs one test
that follows it to the screen.

## Still open

- A sandboxed package can pass on only the codes its Worker protocol lists.
  `capability_unavailable` is not one of them and still counts as an error.
- A panel moved to a new object from another pane, or shown after a reload, may
  know only the object's id; the id then stands in for the title.
