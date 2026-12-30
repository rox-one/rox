---
pr: 400
title: "fix(properties): build the API description again"
date: 2026-12-30
area: "properties"
crates:
  - "properties_service"
paths:
  - "crates/databases/properties_service/src/lib.rs"
severity: ci
source: written
---

# fix(properties): build the API description again

[#400](https://github.com/rox-one/rox/pull/400).

## Symptom

`cargo build -p properties_service` stopped with `queries overflow the depth
limit!`, so the job that generates the web API clients from the Rust servers
failed for every branch.

## Root cause

The crate binds the properties routes to their concrete repository, access and
notification types. Computing the layout of the `list_properties` future over
those nested generic types takes 130 more query steps, and the compiler's
default limit is 128. `cargo check` does not compute that layout, so it passes.

## Fix

The crate sets `recursion_limit = "256"`, as the other crates that compose deep
service types do. No code that runs has changed.

## How it was found

The generated-code job failed on an open branch that does not touch the crate;
the same build then failed locally on `main`.

## Prevention

None added. The generated-code job already builds this crate; `cargo check`
alone is not proof that a crate of composed service types compiles.

## Prior art

None found in the postmortems. The memory and agent session crates already
raise the same limit.
