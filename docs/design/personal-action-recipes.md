# Personal action recipes — BL-07.1 phase 1

Status: bounded evaluator only. This is not a running extension or a public
authoring feature, and it does not change the installation, permission or
execution lifecycle.

## Why this slice

The extension manifest is documentation, not executable authority. The signed
catalog and build-provided handlers are the sources of live package tools.
Personal extension drafts are intentionally declarative-only; their validator
rejects agent tools and other executable handlers. `DraftExtension`'s
`previewConsent` field is an assertion in the request, not the server's
digest-bound consent record. Neither a draft nor its declared permissions may
be promoted into a live tool just because that field is true.

Instead, start with a closed, versioned data recipe that the host evaluates with
no ambient access. This allows a user to define a repeatable, useful data
conversion later without loading arbitrary JavaScript or Rust from an index.

## Version one

The evaluator accepts serialized JSON for the recipe and the arguments, and
returns a JSON object or a closed error. Example:

```json
{
  "version": "v1",
  "fields": [
    {"name": "customer_id", "value": {"op": "copy", "path": ["customer", "id"]}},
    {"name": "first_item", "value": {"op": "copy", "path": ["items", 0]}},
    {
      "name": "summary",
      "value": {
        "op": "text",
        "parts": [
          {"kind": "literal", "text": "Customer: "},
          {"kind": "input", "path": ["customer", "name"]}
        ]
      }
    }
  ]
}
```

With arguments `{"customer":{"id":17,"name":"Иван"},"items":["example"]}`,
the output is `{"customer_id":17,"first_item":"example","summary":"Customer: Иван"}`.
Paths use literal JSON object keys or numeric array indices; they are not shell,
JSONPath or JavaScript expressions. An empty path refers to the supplied input.
A missing path, mismatched container, non-string text part, malformed or
over-limit value refuses the entire evaluation. A present null value is valid
for copying. Output remains untrusted JSON/text, never raw executable HTML.

The schema refuses unsupported versions, unknown fields, unknown operations and
duplicate output names. Output names are bounded ASCII identifiers and reject
prototype-sensitive names. Limits: 8 KiB recipe, 16 KiB input and serialized
output (including escaping), 16 nesting levels, at most 16 output fields and
16 segments per source path, 128 byte object keys in paths, and an aggregate
budget of 128 field/part/path steps. The evaluator checks the escaped JSON
size incrementally; it returns static errors rather than echoing inputs.

No process, file, network, secret, model, database, SDK, extension tool, other
recipe, clock or random operation is available. The only outputs derive from
explicit literals and the provided arguments. This PR adds no endpoint, database
record, catalog registration, route, package handler or permission.

## Next phase: authoring, activation and discovery

The next slice requires a separate, reviewed lifecycle, not weakening the
declarative draft validator:

- Store a versioned **personal** recipe against a server-derived owner and
  effective profile; quota and expiry/disable state are checked transactionally.
  Validate the recipe before save and bind activation, schema and exact recipe
  digest/generation. The owner approves/activates through a human-authenticated
  UI; never trust a tool-supplied user id, profile, activation flag, or
  `previewConsent`. Edits invalidate previous activation and require review.
- Use one trusted, built-in interpreter/registration adapter. Dynamic
  names must occupy a reserved, collision-checked namespace; use a server-issued
  registration for routing, never infer authority by parsing a tool name.
  Do not auto-install or sign a user definition as a marketplace package.
- Offer active recipes for the caller's effective profile at turn start, with
  schema and metadata. Enforce the existing `ScopedToolGate`, resolved
  `acting_as` identity, safe mode, `SessionToolScope` (unattended sessions
  do not gain actions automatically), and team policy. Treat user metadata as
  untrusted; do not make a declaration itself a grant.
- Recheck ownership, profile, exact active generation/digest, expiry, consent,
  revocation and host decision at every invocation. Use the same bounded
  evaluator; do not run stale registrations. Audit only identifiers/outcome,
  not payloads. An action remains a pure transform with no new capabilities.
- One minimal end-to-end acceptance: Alice creates and explicitly enables a
  recipe, the next owner-driven turn lists and runs it against dummy input.
  Bob, other profiles, safe mode, restricted/unattended sessions and revoked,
  expired or edited generations cannot list or invoke it (including stale
  registrations). Test concurrent activate/revoke, quota, collision and refusal
  without payload leakage.

Relevant existing boundaries:
`crates/extensions/extensions/src/domain/drafts.rs` (draft validation);
`inbound/agent_tools/management.rs` and `ports.rs` (draft management tool and
port; confirm real storage wiring before relying on it);
`compose/agent.rs` and `compose/dispatch.rs` (profile listing, safe mode,
registered handler and allow list);
`inbound/agent_tools/package_tools.rs` (caller-specific listing, host decision,
session scopes, cancellation and result limits);
`domain/authority/tool_call.rs` (authoritative host policy and monotonic
advisory decisions), and the consent/activation service and store.
Existing package tests are the model for stale-registration and cross-account
regressions. Keep arbitrary host execution out of scope.
