# SDK MCP tools

The ChatGPT MCP server's tool surface, generated from the public SDK: each
public method is an operation run as the caller.
`scripts/generate.ts` writes the catalog to the gitignored `generated` folder;
`src/tools.ts` groups operations into `<entity>_read` / `_write` / `_delete`
tools with an `op` union (snapshotted in `src/__snapshots__/`); `src/call.ts`
validates with Zod and calls it ([MCP surfaces](../../docs/architecture/mcp-surfaces.md)).

`scripts/kind-table.ts` (same SDK reader, `scripts/sdk.ts`) writes the kind
table (`src/generated/kinds.json`, shape in `src/kind-table.ts`) agent permissions
read: members keyed as a program calls them (`Task.access.grant`), inherited ones
per exposing class, private and `@agent-exclude`d ones `hidden`. Code mode embeds
it for `crates/ai/code_mode/sdk_catalog`; review `src/__snapshots__/kinds.snapshot.json`.

## Tags
Each public SDK method has exactly one of `@readonly`, `@write` (undoable),
`@send` (only sends something new outside Macro; gets its own `<entity>_send`
tool) or `@destructive`, plus `@openworld` and `@idempotent` when true.
`@mcp-exclude <reason>` leaves a method or class out of MCP only: every member
that reaches Macro still needs a tag (lazy `this.field(...)` accessors are reads). `@agent-exclude <reason>` hides a
member or class from agents' programs. Generation fails on an untagged
method, a parameter JSON can't carry, or a class no operation can reach (add a
`static byId` or exclude it).

## Checks
After `bun install --frozen-lockfile` at the root and in `packages/sdk`:
`bun run type-check`, `bun run test` here. A changed SDK signature or tag changes
both tool snapshots and grouped memberships: review, then `bunx vitest run -u`.

## Gotchas
- Input fields and iterable limits live in `src/catalog.ts`, shared by the
  schema writer and validator.
- A failed `webUrl()` lookup never replaces a result.
- Results serialize handles by `toJSON`, other classes by name: no client leaks.
- Handle-only builders (`thread.channel()`), `byId` and `toJSON` are not
  operations; argument-free sub-object calls and readonly sub-object properties
  are paths to its operations.
- Groups are code mode's entity directories (`code-mode-sdk/scripts/catalog.ts`),
  renamed or merged by `GROUP_NAMES`; the leftover `core` group stays empty.
- A kind-table result typed as a class with subclasses (`Document`) lists them
  all unless the member's code builds exactly it, through one delegating call.
- TSDoc serves code mode and these tools: no steering (`preferred`), no
  comparing Macro with other apps. `macro.*` refs are rewritten, `{@link}` dropped.

## Capability index
`bun run capabilities`, `integrations` (OpenAPI adapters), `effects`, `proposals` and
`policy` have sections in [MCP surfaces](../../docs/architecture/mcp-surfaces.md). Keep
source-bearing reports and graph snapshots private, never authorize from proposals,
and recheck helpers and handlers before adding or updating a fingerprint.
