# Code graph

`just x code-graph` (`just x` runs `cargo x` / `xtask`) builds one graph of the repository from committed files and
answers four questions: what a change reaches, which tests to run for it, where
open branches meet, and what a new extension permission opens. Every edge names
the file and line it comes from and how sure it is; what cannot be read is
listed, not hidden.

It is a reader. It runs no code of the repository, calls no service and opens no
database. `overlap` merges branches in git's object store; no branch or file
changes. Nothing may use the graph to grant access or to skip a required check.

## Questions

| Command | Answer |
| --- | --- |
| `just x code-graph impact` | Tests, routes, SDK methods, commands, effects and unknown areas a change reaches |
| `just x code-graph tests` | The tests to run, as commands, with the chain that led to each package and what may be missed |
| `just x code-graph overlap A B …` | Conflicts, shared functions, tables, migrations and permissions, and code of one branch that uses what another changes |
| `just x code-graph permissions` | New or changed extension capabilities and selected-locale permission reasons, or all for one extension with `--extension <ID>`: what each opens, why it is asked for, which code uses it, and the surest (then shortest) call chain from each contribution's handler to reachable effects (`--locale ru` for Russian); includes web-only bundled manifests under `apps/web/src/extensions/` |
| `just x code-graph explain NODE` | Every edge of one node; part of an id lists the matches |
| `just x code-graph path FROM TO` | The surest chain following dependency edges from `FROM` to `TO` |
| `just x code-graph recall` | Whether the graph finds the tests a finished change edited itself |
| `just x code-graph coverage` | What was read, how edges were found, what is not seen |
| `just x code-graph build --out DIR` | The whole graph as sorted JSON lines and a manifest |

A change is `--base` (default `origin/main`, from the merge base) to `--head`
(default `HEAD`); single-revision commands (`explain`, `path`, `coverage`,
`build`) take `--rev` (default `HEAD`). Uncommitted edits are not read. `--json`
gives the same answer as data. A question about a change takes about a minute
and 2 GB of memory.

```
just x code-graph tests --base origin/main
just x code-graph overlap origin/feat/a origin/feat/b
just x code-graph permissions --base <commit>^ --head <commit>
just x code-graph permissions --extension <id>
just x code-graph permissions --base origin/main --locale ru
```

The permissions comparison also checks reason keys and strings in the selected
locale even when the grant is unchanged. Review both English (the default) and
Russian when changing translations. Canonical JSON and web-only literal
TypeScript default-export locale maps are read from the requested revision.
A missing or unreadable locale is flagged as unverified, not accepted as a
valid reason; use the full extension report to inspect unchanged grants.

## Agent checkpoints (local, advisory)

Agents working on cross-package, API, effect, or shared-service changes use a
private before/after context rather than copying graph reports into chats or
PR comments. From a clean linked worktree, before editing:

```sh
python3 tooling/xtask/code_graph_context.py before --base origin/main
# Optional: --node 'path#symbol' for planned scope (repeat up to four).
# Optional: --peer refs/heads/feat/other for known concurrent work (up to four).
```

Open the file identified by the command locally. It contains schema version 1,
the requested base ref, resolved base tip, merge base, immutable HEAD, graph
source tree and dependency lock IDs, wrapper digest, and the original graph
JSON (including evidence, confidence, surfaces, effects, test selection and
unknowns). The command uses the existing graph CLI, not a second analyzer.
A fresh task branch can have empty impact; use planned-node explanations and
normal source inspection to choose scope. An explanation is not a prediction
of an uncommitted edit. Peer comparisons are explicit, local committed refs,
pinned at the before checkpoint; no remote fetching or implicit scanning of
other worktrees is performed.

After committing the intended changes on the same task branch, run:

```sh
python3 tooling/xtask/code_graph_context.py after
python3 tooling/xtask/code_graph_context.py read
```

Agents consume `current.impact` for the entire PR range,
`current.since_before` for the task's incremental diff, and
`current.overlap` for the pinned peers. Review `tests.run` and `tests.whole`
first; inspect `maybe`, `remote`, `uncovered`, all unknown categories, and
the explanation chains. Compare added/removed/reachable effects and API
surfaces before and after; if `graph_tool_changed` is true these reports may
also differ because the analyzer changed. No peers means overlap is
`not_requested`, not clear. These are suggestions, never commands to
execute without inspection, and no effect or test absence proves safety.

The script returns only a local path. It atomically writes a mode-0600 JSON
file into the current worktree's mode-0700 Git metadata directory at
`rox-agent-graph/context.json` (therefore outside the tracked tree).
It refuses dirty or stale revisions, a moved base tip or merge base, and
non-descendant after checkpoints. Start a new before checkpoint after
rebasing or changing the base or peer set. It reports command failures as
unavailable and preserves the last completed checkpoint; do not reuse an old
artifact as evidence of a failed analysis. Keep the report local; never upload,
paste or commit it, including into CI artifacts. Remove that one file when
no longer needed. No production service, remote runner, CI dispatch or model
call is made. Each graph query has a seven-minute subprocess timeout; run only
for relevant work with sufficient local resources. If unavailable, record
the limitation and use ordinary review and test selection. Required CI is
always unchanged.

The wrapper's fixture tests use tiny Git histories and a fake graph CLI:
`python3 tooling/xtask/code_graph_context_test.py`. They test checkpoint
provenance and privacy, not the analyzer's recommendation recall. Use the
existing `recall` command for measured edited-test recall (not real-world
coverage).

## Nodes and edges

| Source | Gives |
| --- | --- |
| Rust and TypeScript syntax (tree-sitter) | functions, types, tests, calls, name uses, logs, SQL text, addresses |
| `Cargo.toml`, `package.json`, `tsconfig.json` | package dependencies, aliases, test scripts |
| `packages/sdk/specs/*.json`, `#[utoipa::path]` | routes, and the handler behind each |
| Migrations | tables and views, and the files that make or change them |
| `extensions/*/rox-extension.json`, `apps/web/src/extensions/*/rox-extension.json`, `extensions/locales/`, `apps/web/src/lib/i18n/locales/` | extensions (including web-only bundled manifests), contributions, capabilities, reasons |
| Notification, topic and agent tool registries | notifications, event topics, agent tools |
| `src/rules.toml` of the crate | effects no declaration names |

Each edge has an **origin**: `declared` (a manifest, specification or attribute
says so), `syntax` (read from code) or `rule` (matched by a pattern); and a
**confidence**: `resolved` (the names lead to exactly this target), `inferred`
(the only target that fits) or `ambiguous` (one of several, at most one is
right). A chain is as sure as its weakest edge, and the surest chain is shown.

## Effects

`sends_data`, `paid_llm`, `deletes` and `schema_change` are marked on the
function that causes them. Deletion and schema change come from SQL; the rest
come from rules, so they are `inferred`. The report keeps effects a change
**adds** apart from effects that existing code it reaches already had.

Direct vendor SDK rules infer model calls from recognizable resource methods and
imports. DynamoDB batch-delete rules look for `batch_write_item` and
`delete_request` in the same function, not in separate helpers or arbitrary
request values. These are pattern matches, not a proof of runtime calls or
complete coverage.

To teach the graph a new client, provider or queue, add a rule to
`tooling/xtask/crates/xtask_code_graph/src/rules.toml`.

## How far to trust the tests

- **Run these**: a chain of resolved or inferred edges leads from the test to
  the change, and the test's package depends on the changed package.
- **Maybe**: only an ambiguous chain does. Counted by package, not listed.
- **Remote**: the test reaches the change only through an HTTP request, so it
  runs against a fake server unless it is an end-to-end test.
- **Whole package**: a manifest, snapshot, fixture or unread file changed.
- **No package**: the root manifest, vendored or generated code changed. The
  graph cannot say what to run, so it names the file.

Read the **Unknown** sections of the same answer too. They list what the change
touches and the graph could not follow, such as a changed import, an unresolved
name, or a method with an everyday name (`get`, `remove`), whose callers are
found only where the receiver's type is written.

The answer errs towards more. A new interface text changes the message
catalogue, which every view reads through `t`, so it reaches most web tests.

The selection orders work before a push. It does not replace
`just x nextest-filter`, `vitest --changed` or PR CI, which select by package
and stay the ones that decide.

## How far to trust an overlap

Branches are compared on the graph of the base. A call that a branch adds has no
edge there, so it is matched by name and listed apart as "may use". A name that
more than four items share is left out, and an everyday name counts only with
its type (`NoteService::new`); the answer says how many calls that skips. A table that one branch alters is
reported against code of the other that reads it, whichever column changed.

## What it does not see

`coverage` prints the current list and counts. The main areas: calls observed in
a running system, GraphQL operations to resolvers, code that macros and derives
make, Rust and TypeScript types beyond written ones, routes and SQL put together
at run time, the page a browser test opens, and languages other than Rust and
TypeScript. An unknown area a change touches is printed in its report.

## Reproducing a graph

Facts of a file depend only on its path and content; there is no cache on disk
and no time in the output. The manifest holds the commit, the hash of the rules
and the hash of the graph, so two builds of one commit are equal byte for byte.
There is nothing to refresh: every question reads the revision it is asked about.

## Next to the SDK graph

`packages/sdk-mcp` has its own graph of the TypeScript SDK: operations, effects
and proposals, with the TypeScript compiler (`bun run graph`, `capabilities`,
`effects`; see [MCP surfaces](../architecture/mcp-surfaces.md)). That one is the
authority on SDK operations. This one covers the backend, the app, tests and
extensions, and joins the SDK only by the routes its methods request.
