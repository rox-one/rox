# Blood-inspired architecture: baseline and roadmap

Status: BL-01 static architecture review, 2026-12-28. Reviewed main at
`755672c10c2d601642a80f2945961fd333a2c1f8`. This is a proposal, not a
description of new shipped behavior. RV is paused; existing PRs remain
independent. No runtime, deployment or CI configuration changes are included.

## Goal

Use the existing Rust and TypeScript architecture to obtain the benefits of
expressive types, compile-time generation, content-addressed definitions,
typed effects, discoverable extensions, and dependency-aware development.
Do not introduce a new implementation language, rewrite the application,
or create duplicate registries. Treat language comparisons as inspiration,
not evidence of improved performance.

## Existing foundations and next steps

| Area | Evidence in the reviewed tree | Assessment and next step |
| --- | --- | --- |
| Typed domain logic | [Entity mutation traits](../../crates/entities/entity_mutation/core/src/capability.rs) place access requirements and mutation effects with domain implementations; [layer rules](../../.config/layers.toml) constrain crate dependencies. | Established for entity mutations. BL-03: choose a concrete repeated domain pattern, simplify its types or composition, and compare code and behavior before and after. No broad macro refactor. |
| Compile-time/build-time generation | [Manifest types](../../crates/extensions/extension_manifest/AGENTS.md) generate JSON Schema and TypeScript; [SDK](../../packages/sdk/README.md) generates API types and reference docs; [generated workflow checks](../../tooling/xtask/crates/xtask_workflows/src/workflows/check_generated.rs) compare Rust workflow definitions with outputs. | Established in multiple domains. BL-03 and BL-06: extend existing generators only where duplicate declarations or drift are measured. Keep runtime-discovered capabilities separate from compile-time artifacts. |
| Content-addressed code | [Definition store](../architecture/mcp-surfaces.md#definition-store) and [GraphStore](../../packages/sdk-mcp/scripts/graph-store.ts) already store immutable SHA-256 definitions and revisions, including dependency edges, in a private filesystem-backed object store. [Catalog](../../crates/extensions/extension_catalog/AGENTS.md) has canonical content hashes and immutable package versions. | Partial: SDK definition storage and release integrity are distinct from a general application code database. BL-04: benchmark and extend the existing store only for a demonstrated use case. SQLite is an option, not a required migration. Preserve Git as the source of truth. |
| Effects and permissions | [Entity mutation effects](../../crates/entities/entity_mutation/core/src/capability.rs), [extension capability vocabulary](../../crates/extensions/extension_manifest/src/capability.rs), and [SDK effect registry](../architecture/mcp-surfaces.md#effect-registry) already describe selected actions with typed or reviewed metadata. | Partial across surfaces. BL-05: map their ownership and coverage; use explicit unknown/stale classifications. Descriptive effects are not authorizations; existing domain and host checks remain authoritative. Do not change runtime policy modes in this work. |
| Extension registration | [Contribution types](../../crates/extensions/extension_manifest/src/contribution.rs) describe extension points; [extension service](../../crates/extensions/extensions/AGENTS.md) owns installation state and permission lifecycle; [dispatcher](../../crates/extensions/extensions/src/compose/dispatch.rs) attaches registered handlers. | Existing declaration-driven platform. BL-07: verify install-to-discovery lifecycle for built-ins and workspace-authored extensions separately. A manifest is not executable code and registering a descriptor is not equivalent to loading an arbitrary runtime handler. |
| Agent tool metadata and validation | [SDK MCP generator](../../packages/sdk-mcp/AGENTS.md) builds tools from SDK types and documentation; [validators](../../packages/sdk-mcp/src/validate.ts) use the same schemas; [code mode](../../packages/code-mode-sdk/README.md) checks TypeScript against SDK declarations before execution. | Established for public SDK; extension parity needs verification. BL-06/07: unify descriptor projection where owners agree, expose accurate schemas and actionable validation diagnostics. Only normalize unambiguous representations; do not silently change intent, permissions, target, or cost. |
| Semantic dependency graph | [Capability index](../architecture/mcp-surfaces.md#capability-index), [graph](../../packages/sdk-mcp/scripts/graph.ts), [merge](../../packages/sdk-mcp/scripts/graph-merge.ts), [Rust evidence](../../packages/sdk-mcp/scripts/rust-evidence.ts), [graph trials](../../packages/sdk-mcp/scripts/graph-trials.ts) and crate layer rules already provide static call edges, API links, history, merge, related SDK tests and limited backend evidence. | Partial: resolved SDK calls, not the entire Rust/backend/plugin graph. BL-08: extend coverage incrementally using build metadata, route/operation identifiers, explicit declarations and runtime evidence; keep unresolved edges visible. |
| Incremental CI and preview | [PR CI](../development/ci.md) already documents opt-in checks and path-based selection; [web preview generator](../../tooling/xtask/crates/xtask_workflows/src/workflows/web_preview.rs) builds a PR web preview; [local stack guide](../development/running-locally.md) describes isolated service development. | Source and GitHub workflow registration confirmed. Successful full-stack preview not verified. BL-02: inventory and prove a disposable non-production stack before selecting hosting. BL-09: use dependency evidence for review context and additional checks, retaining conservative broad checks when uncertain. |
| Resource and concurrency scaling | Existing async service architecture and [CI timing approach](../../tooling/xtask/crates/xtask_workflows/src/workflows/pr_ci.rs) supply a starting point. | No workload measurement in BL-01. BL-10: profile representative traffic and concurrency before choosing changes. No claimed throughput multiplier or mandatory Kubernetes migration. |

### Boundaries of the current definition graph

The graph documentation explicitly limits its analysis to resolved SDK calls
and selected test references. Imported types, dynamic dispatch, runtime
conditions, and changes solely in the backend may be outside its evidence.
Do not interpret an empty list as proof of no effects or dependencies.
Source-bearing graph snapshots and detailed reports must remain private.

The intended graph is a read-only development index, not a new source of
authorization. Distinguish declared, statically observed, runtime observed,
and unknown edges. Preserve provenance and revision for each edge. Use
existing stable identifiers, avoid a second graph implementation, and keep
the graph usable without access to production data.

### Questions for the graph pilot

| Question | Existing starting point | Additional evidence needed |
| --- | --- | --- |
| Which operations send data outside the application or modify data? | SDK hints, effect registry, extension capabilities | Backend and extension coverage, conditional and unknown edges |
| Which actions can initiate billable model requests? | Action and capability declarations | Model/billing call relationships and measured usage |
| Which changes affect database schemas, API or SDK? | Route keys, generated schemas, crate graph | Migration-to-query and service-to-client mappings |
| Which tests relate to a changed definition? | SDK graph test links and path filters | Rust and integration coverage, safe fallback for missing edges |
| Which functions consume the most resources? | Existing observability infrastructure | Representative traces/profiles, not static inference |
| Which agents work on related code? | Branch and revision identities | Authorized worktree/PR activity, timestamps and affected definitions |
| Why did an extension request a permission? | Manifest and capability declarations | Traceable descriptor-to-handler-to-effect explanation |

Start with one SDK operation family and its owning backend service. Select
a pilot jointly with the owners. Demonstrate a stable cross-layer identity,
an inspectable explanation and an explicit unresolved relationship, then
evaluate broader coverage. Do not treat graph-selected tests as a complete
replacement for the normal checks.

## BL tracker

All implementation tasks are pending unless explicitly marked otherwise.
P0 is foundational or release-adjacent, P1 is product/developer architecture,
P2 is measurement-driven future scaling. Avoid production changes before the
release and until specifically approved.

| ID | Priority | Status | Deliverable / acceptance criterion |
| --- | --- | --- | --- |
| BL-01 | P0 | Static review complete; review pending | This baseline, evidence links and scoped next steps; unknowns explicitly recorded. |
| BL-02 | P0 | Next, not started | Inventory current preview deployment and local stack; demonstrate a disposable isolated full-stack preview with test data, health checks, bounded resources and reproducible cleanup. No production credentials/data. Hosting decision after inventory and capacity check. |
| BL-03 | P1 | Planned | Identify one high-friction domain workflow; use existing typed Rust and generation patterns; preserve external contracts and verify behavior, build time and complexity before wider adoption. |
| BL-04 | P1 | Planned | Verify definition and package storage coverage; compare existing object store with targeted alternatives only if a measured constraint justifies it. |
| BL-05 | P1 | Planned | Produce an ownership/coverage map for existing effect metadata and one cross-surface descriptor pilot; distinguish unknown effects and keep actual authorization unchanged. |
| BL-06 | P1 | Planned | Extend a proven generator to keep a tool's schema, description and validator consistent from one authoritative declaration; demonstrate a change in generated artifacts. |
| BL-07 | P1 | Planned | Verify eligible extension actions become discoverable with current metadata when enabled and cease to be offered when disabled; preserve lifecycle and authorization checks. |
| BL-08 | P1 | Planned | Extend existing SDK graph with a narrow backend/extension relationship slice, stable identities, evidence and unknown boundaries. Answer pilot impact queries. |
| BL-09 | P1 | Planned | Integrate read-only impact reporting in existing development workflow; compare targeted and baseline checks and retain full/conservative fallback. |
| BL-10 | P2 | Deferred | Establish representative workload/capacity data; decide concurrency or infrastructure changes from measurements. |

BL-02 is independent of the RV pause. BL-03/05/06 can make small independent
changes after owner review. BL-04 and BL-08 share the definition-store
foundation; BL-07 needs a stable descriptor contract, and BL-09 depends on
verified graph coverage. Prefer small upstream-compatible PRs.

## RV tracker: acceptance checkpoint (2026-12-28)

RV is the reliability/verification track, distinct from the Blood-inspired
architecture track. This checkpoint reconciles the original plan with the
merged pull requests and the implementation inspected on main at
`e16f56ecad97cc63c01452fff3cf3854d3f1c9b3`. It is not a new test or
performance run. All five implementation PRs below are merged; their
original focused results do not establish full-workspace acceptance.

| ID | Status | Evidence / remaining work |
| --- | --- | --- |
| RV-01 | Initial audit completed | No independently verified standalone report link; scope captured in the original review and this tracker. |
| RV-02 | Implementation merged | [#38](https://github.com/rox-one/rox/pull/38), merge `b3dfee87`; reported 10 focused core tests passed. Independent finite model: 66 reachable states, 1,518 candidate transitions and nine deliberate policy-fault variants. It is not a proof of the production service. |
| RV-03 | Implementation merged | [#39](https://github.com/rox-one/rox/pull/39), merge `d8af96d9`; reported 16 focused tests passed (9 core, 7 PostgreSQL). Membership/ownership, single-winner concurrent decisions and consumes, and expired consumes; nondeterministic smoke concurrency is not exhaustive lock-interleaving coverage. |
| RV-03.1 | Expiry correction merged | [#43](https://github.com/rox-one/rox/pull/43), merge `718a083f`; reported 13 focused tests passed. Decision-time expiry checks after row locking, regression tests and SQLx cache entries; [postmortem](../../postmortems/2026/2026-12-28-pr43-enforce-approval-expiry-at-decision-time.md). |
| RV-04 | Implementation merged | [#49](https://github.com/rox-one/rox/pull/49), merge `dcf232bc`; reported 9 focused tests passed. Fixed-seed Proptest generates 256 sequential histories of up to 64 actions against the real service with in-memory ports. It does not cover multiple admitted agents, generated request creation, or real transaction concurrency. |
| RV-05 | Implementation merged | [#51](https://github.com/rox-one/rox/pull/51), merge `2ad55acd`; reported 13 focused tests passed, including six new recovery tests. Tests inject repository/delivery failures in memory; real integration and retry/backoff timing remain outside their scope. |
| RV-06 | Existing CI integration; verification outstanding | Existing Rust workspace nextest jobs cover these packages after merge, but the latest inspected full run did not reach the Rust tests. Confirm execution successfully before acceptance; no separate RV workflow is needed solely to duplicate the current suite. |
| RV-07 | Consolidated into BL-10 | Reuse the [agent capacity baseline](../development/agent-capacity.md); representative end-to-end resource/latency measurements remain outstanding. |
| RV-08 | Consolidated into BL-10 | Deterministic limit/cleanup tests exist, but no confirmed workload-level resource regression baseline or comparison gate. Establish repeatable data and agreed thresholds before gating. |
| RV-09 | Proposed archive, not scheduled | The architecture decision is to borrow useful language concepts within Rust/TypeScript, not rewrite the product or compare unrelated toy implementations. Reopen only for a concrete architectural decision needing a controlled comparison. |
| RV-10 | Documentation checkpoint recorded; acceptance outstanding | This tracker records the merge evidence, known coverage boundaries and remaining verification criteria; full acceptance depends on RV-06 evidence. |

The merged test modules remain registered in
[`agent_approvals_core`](../../crates/ai/teammates/agent_approvals/core/src/service.rs)
([model](../../crates/ai/teammates/agent_approvals/core/src/service/test.rs),
[generated histories](../../crates/ai/teammates/agent_approvals/core/src/service/property_tests.rs),
[recovery](../../crates/ai/teammates/agent_approvals/core/src/service/recovery_tests.rs))
and
[`agent_approvals_outbound`](../../crates/ai/teammates/agent_approvals/outbound/src/postgres/test.rs).
Focused counts overlap across independent PRs; do not sum them as a
combined test result.

### RV-06 / RV-10: remaining acceptance evidence

- The original PRs' CI gate was still pending at inspection, despite merge.
  Current [CI guidance](../development/ci.md) documents opt-in PR checks,
  post-merge workspace nextest against PostgreSQL/Redis, and the Rust train.
  PR CI's scope is not equivalent to the full Rust workspace.
- The inspected post-merge [Main Tests run 52276353720](https://github.com/rox-one/rox/actions/runs/52276353720)
  tested `f40d6c45fdc6ce4ce11ee977af8fdc3954732e0d` on 2026-12-28.
  All three Rust shards failed at **Build code-mode assets**, before
  nextest; the preceding manual run was canceled. No test result for
  these RV packages is established by either run. Do not interpret setup
  failure as a failure of a specific approval test.
- Record a successful focused run of both `agent_approvals_core` and
  `agent_approvals_outbound` on a pinned current revision with the
  repository's normal toolchain and disposable test database/schema.
  Retain the output identifying the model, generated histories,
  recovery, concurrency and expiry tests. A full normal Rust suite
  or documented successful CI lane on the accepted revision is the
  final integration evidence; include run references and any failures
  or exclusions in the acceptance update.
- Any additional coverage of generated concurrency, multiple agents,
  real delivery, or backoff timing should be justified as a separate
  regression task, not presented as already implemented by RV-02–05.

### RV-07 / RV-08: evidence carried into BL-10

The existing capacity tests use stand-in runs and scratch databases; their
2026-12-24 measurements document queue latency, active-run limits and
cleanup, not a production workload profile. For the shared BL-10 work:

1. Pin representative scenarios, revision, hardware, toolchain, database
   version, configuration and concurrency; include queueing, delegated
   work, normal approval/consume and a recovery scenario. State which
   runs use stand-ins versus real model/sandbox integration. Use
   isolated data and a bounded test budget, not production user data.
2. Repeat each scenario to capture throughput, queue and end-to-end
   median/tail latency, errors, time-to-cancel, CPU and peak RSS; record
   database work and model cost only when measured. Identify bottlenecks
   from actual profiling, not just static graph inference.
3. Save comparable baseline/candidate measurements and variance. Agree
   thresholds from repeatability and a service objective before making
   regression checks gating; initially publish advisory results and
   preserve existing correctness checks.
4. Record the evidence, unresolved limits and regression threshold
   decisions in the BL-10 deliverable. This closes the remaining RV
   performance work without a duplicate benchmark subsystem.

## Verification and limitations

BL-01 inspected repository documentation and selected implementation at the
recorded revision. GitHub workflow metadata on 2026-12-28 listed PR CI and
Web Preview as active; their latest three visible runs were skipped. The
Main Tests run metadata was not available via the queried workflow filename.
Registration alone does not demonstrate a working isolated preview or test
gate. No workflow was triggered, no environment was deployed and no live
service or source-bearing graph report was generated. This static review
does not establish coverage counts, end-to-end behavior, performance,
or absence of other implementations.
