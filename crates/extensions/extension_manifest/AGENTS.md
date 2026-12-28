# extension_manifest

## What it is

The manifest of a Rox extension release (`rox-extension.json`) and its
validation. `ExtensionManifest` is the source of truth: decoding into it is the
first check, schemars makes the JSON Schema from it, and specta the SDK's
TypeScript. Stateless.

## Start here

- `src/manifest.rs`: `ExtensionManifest` and every top-level field.
- `src/contribution.rs`: `Contribution`, the 14 contribution kinds, `EVENTS`, `model_tool_name`.
- `src/bot_template.rs`: `BotTemplate`, what a new bot starts with.
- `src/capability.rs`: the closed `Capability` vocabulary and `ScopeBound`.
- `src/decode.rs`: `decode_manifest`, step 1, plus the single-manifest rules a schema cannot say.
- `src/validate.rs`: `validate` and steps 2 to 7 (host fit to set).
- `src/surface.rs`: `SlotId` (the places a `slot` fills, with mode and required capabilities); `TransformTarget` and the closed `TransformOp` list of `contentTransform`.
- `src/problem.rs`: `ProblemCode`, the 25 codes of the "Manifest and set" group.

## Boundaries

- Depends on: `dynamic_ui` (a panel's `view` decodes through `dynamic_ui::decode_view`), `serde`, `schemars`, `specta`, `semver`.
- Used by: `extensions` (runs `validate`), `extension_catalog` (curator CLI checks), `packages/extension-sdk` (generated types).

## Recipes

- Add a field: keep `deny_unknown_fields`, add its rule to `decode.rs` if the type cannot hold it, regenerate the SDK outputs (see Checks), extend a fixture.
- Add a capability: add the variant with its wire name to `Capability`, `ALL`, `as_str`, `status`, `scope_forms`; the wire-name test fails until all agree.
- Add a slot: add an entry to `declare_slots!` in `surface.rs` (wire name, mode, input shape, required capabilities) and its description in `catalog.rs`, then regenerate the SDK outputs.
- Add an event: add a row to `EVENTS`; an event outside it is `schema_invalid`.

## Checks

- `cargo test -p extension_manifest`
- After a type change: `just gen-extension-sdk-types` in `apps/web` (`export_manifest_types`, then formatting), then commit `packages/extension-sdk/src/generated` and `packages/extension-sdk/schema`.

## Gotchas

- Problems name a place and the expected shape, never a manifest value: logs, audit rows and the model see them. `decode.rs` drops the value serde quotes; a test feeds a secret-looking value.
- `Contribution` uses struct variants: specta-serde 0.0.12 exports an internally tagged newtype variant as externally tagged.
- Serde buffers an internally tagged contribution, so a decode problem inside one names `contributions[i]`, not the field.
- Checked strings implement `Deserialize` and `JsonSchema` by hand (`ids.rs`) instead of nutype: nutype derives schemas only for schemars 0.8.
- A rule that needs a host fact (versions, exports, messages, other packages) belongs in `validate.rs`, never in `decode.rs`: decoding must give the same answer on every host.
- `host_limits` holds proposed constants. A manifest limit may only lower them.
