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

## BL checkpoint: four architecture goals (2026-12-28)

This checkpoint supersedes the *pending* implementation statuses in the
original BL tracker above, not the original scope or evidence boundaries.
Reviewed the architecture at `8187fd5da7d78b74a1f144a5926ab0fd612d87a5`
and checked the subsequent main revision
`093deb7bef0165fcbfd4e6039163ced146f265af`. The following PRs are merged;
merge status is not proof of production rollout or end-to-end acceptance.
The decision remains to borrow useful language ideas within Rust/TypeScript,
not adopt Blood as the implementation language or replace Git with a database
without a measured need.

| Goal | Implemented evidence | Remaining gap |
| --- | --- | --- |
| Expressive types, compile-time generation, faster iteration and preview | [#78](https://github.com/rox-one/rox/pull/78) single typed declaration for 27 extension slots; [#82](https://github.com/rox-one/rox/pull/82) shared operation input schema/validation; [#261](https://github.com/rox-one/rox/pull/261) optional authenticated browser smoke on the disposable stand. | These are bounded pilots, not whole-codebase deduplication or lazy evaluation. The backend stand is proven; the browser path and an accessible isolated full-stack preview for human acceptance are not. No 100x throughput or build speed claim. |
| Content addressing and typed effects for reusable operations | [#80](https://github.com/rox-one/rox/pull/80) measures content-addressed SDK graph reuse (1,417 of 1,418 objects shared in the reported one-comment experiment); [#81](https://github.com/rox-one/rox/pull/81) measures effect descriptor coverage; [#246](https://github.com/rox-one/rox/pull/246) expands graph effect rules and extension permission chains. | Immutable SDK definitions and package hashes are not a general runtime code store. The historical SDK effect report was 170/1,057 mapped, not a current coverage claim. Runtime-observed effects and end-user composition of authorized entities are still missing. Preserve existing source-of-truth and host authorization boundaries. |
| Metaprogramming, agent self-repair and live discovery of user actions | [#82](https://github.com/rox-one/rox/pull/82) shares declarations between tool schema and validator; [#84](https://github.com/rox-one/rox/pull/84) exposes versioned extension tool descriptions; [#249](https://github.com/rox-one/rox/pull/249) adds schema-derived diagnostics, TypeScript/symbol suggestions and validator caching; [#259](https://github.com/rox-one/rox/pull/259) implements the bounded personal recipe evaluator. | Diagnostics are not automatic repair of arbitrary agent errors. Personal recipes are deliberately disconnected from storage, API, authorization and live tool discovery; users cannot yet activate one as an agent tool. Implement the reviewed lifecycle in [personal action recipes](personal-action-recipes.md), without exposing arbitrary host code execution. |
| Dependency graph in the everyday agent workflow | [#88](https://github.com/rox-one/rox/pull/88) traces SDK/API callers and candidate tests; [code graph](../development/code-graph.md) indexes committed Rust/TS code, APIs, SDK, tests, migrations, extension capabilities, notifications and logs; [#246](https://github.com/rox-one/rox/pull/246) expands effects, manifests and review instructions; [#260](https://github.com/rox-one/rox/pull/260) adds a separately bounded, non-gating CI advisory. | Graph output has provenance and confidence, but static analysis cannot establish runtime behavior/missing edges. The advisory aggregates counts; it does not automatically invoke all candidate tests or insert per-change evidence into every agent's context. Detailed graph evidence remains private. |

### Specific graph questions and current boundaries

| Question | Current answer |
| --- | --- |
| Which functions send information outside the app? | Static `sends_data` effects where declared or inferred by rules; incomplete for dynamic dispatch and clients not yet modeled. |
| Which plugins initiate paid model requests? | Static `paid_llm` effects, including known model SDK and gateway methods. This does not establish real costs or every runtime path. |
| Which actions delete user data? | Static `deletes` effect from recognized SQL and vendor operations, including selected soft-delete and batch-delete patterns; partial, not authorization. |
| Which functions are affected by a DB schema change? | Indexed migration/table and dependency relationships, with ambiguity and unresolved uses reported. Dynamically assembled SQL and GraphQL remain limitations. |
| Which tests should run after a method changes? | `code-graph tests` produces candidate commands and chains, with whole-package/unknown fallback. Required checks are unchanged. |
| Which 15 functions are most expensive? | Not established by the graph. [#257](https://github.com/rox-one/rox/pull/257) adds a bounded multi-teammate PostgreSQL capacity benchmark, but the full workload baseline and runtime profiling are outstanding. |
| Which agents are changing dependent code? | `code-graph overlap` compares committed branches and reports shared functions, tables, changes and possible uses. Automatically associating authorized agent/worktree activity with these reports remains outstanding. |
| Why does a plugin need new permission? | `code-graph permissions` reports manifest/localized reason and the surest, then shortest handler-to-effect chain. Missing or ambiguous evidence is not a permission grant. |

### Prioritized follow-up

1. **BL-02 acceptance and release readiness (P0).** Verify the existing opt-in
   browser smoke on a disposable stand, then define an authenticated
   frontend/backend preview suitable for human acceptance, with synthetic
   accounts, seeded data, provider stubs, bounded resources, teardown and
   no production credentials. Expand smoke to a representative cross-service
   workflow. The [#261 stand run](https://github.com/rox-one/rox/actions/runs/52331654509)
   and [subsequent stand run](https://github.com/rox-one/rox/actions/runs/52343264074)
   succeeded, but both skipped Chromium. Earlier
   [backend run](https://github.com/rox-one/rox/actions/runs/52287851136)
   reported 45 Rust E2E cases and cleanup. Do not equate this evidence with
   browser/full-stack human acceptance.
2. **BL-09.3 — graph-guided agent workflow (P0).** Before a multi-package change,
   resolve the relevant revision, obtain impact and overlap reports, include
   the changed APIs/effects/test candidates and unknowns in the agent's
   context, and re-evaluate after committing. Use a private, versioned,
   content-addressed cache keyed by file/rule revision if repeated graph
   builds become a measured bottleneck. Retain conservative required CI,
   show provenance, and measure recommendation recall against existing
   completed PRs. Avoid logging source or private graph evidence in CI.
3. **BL-07.1 phase 2 — personal action activation/discovery (P1).** Implement
   one end-to-end pure recipe lifecycle with server-derived owner/effective
   profile, bounded storage, human consent for exact immutable digest,
   trusted interpreter, current schema and metadata, runtime ownership,
   session policy and revocation checks. Prove create/activate/discover/run
   on the next owner-driven turn; reject cross-owner, stale, expired,
   revoked and restricted/unattended access. Only then consider carefully
   scoped effectful composition; no ambient network/model/secret/host access.
4. **BL-06.1 — deterministic repair (P1).** Extend existing diagnostic hints
   into a bounded retry for unambiguous schema/type/format corrections.
   Use authoritative descriptor versions, validate before and after repair,
   and record outcomes without input payloads. Never automatically change
   intent, recipient, effects, permissions, spending or irreversible
   behavior. Test wrong/ambiguous inputs and the no-repair path.
5. **BL-10 / RV-07–08 — actual resource evidence (P1 after release readiness).**
   Run the existing multi-teammate benchmark on an isolated database and
   record repeated comparable baselines (revision, hardware, median/tail
   latency, throughput, queueing, cleanup). For a real resource ranking,
   attach stable operation/effect IDs to sanitized traces and measure CPU,
   memory, database/queue latency, model cost and external effects
   separately. Report the top expensive operations only from measured
   workloads; choose architecture and scaling changes from bottlenecks,
   not language analogies or claimed multipliers.
6. **RV acceptance, not another parallel architecture track.** [#254](https://github.com/rox-one/rox/pull/254)
   records the reliability checkpoint. Accept focused real-database and
   normal CI evidence when available; do not duplicate CI or reopen toy
   language comparisons. A failure during setup is not proof that the RV
   tests failed.

This checkpoint is a read-only review of source, merge metadata and existing
workflow results. No paid runner, workflow dispatch, deployment, benchmark,
full test suite, or production mutation was performed for this checkpoint.

### Upstream concepts and the ROX boundary (2026-12-29)

The target is not “more tests” or another language. It is to make definitions,
operations, dependencies and authorization requirements explicit enough that
an agent can inspect a change, select evidence, discover current actions and
remain within the same policy boundaries. Existing RV tests are useful
verification of this architecture, not the architecture itself.

Primary references: [Anomaly Blood](https://github.com/anomalyco/blood),
[Blood language guide](https://github.com/anomalyco/blood/blob/dev/docs/guide/language.md),
[Unison's content-addressed code model](https://www.unison-lang.org/docs/the-big-idea/),
and [Koka's effect types and handlers](https://koka-lang.github.io/koka/doc/manual.html).
Blood's public README describes definition-incremental checking and affected
checks, explicit service dependencies resolved at compile time, generated
wire/API code, bounded structured concurrency and model/property tests. It
also labels Blood pre-alpha and warns about ownership/cryptography/TLS
limitations. These are upstream feature descriptions, not evidence that a
particular speed or memory claim transfers to ROX. Haskell-style typed
composition, Zig-style comptime generation, Scala-style composability,
Lean-style explicit invariants and Unison/Koka-style identity/effects are
inspirations, not a requirement to use their compilers or emulate all their
semantics (in particular, implicit laziness or a wholesale SQLite code store).

Acceptance is product/developer behavior, not an isolated microbenchmark:

- **Iteration:** a pinned change has reproducible preview preflight, seeded
  synthetic sign-in, a useful browser workflow, health checks and cleanup;
  graph-guided checks remain advisory until measured safe against broad CI.
- **Identity/effects:** immutable versioned definition digests and explicit
  effect metadata refer to the current authorized implementation. A digest
  is neither execution authority nor a reason to migrate the Git source of
  truth into an application database. Start with one owner-only pure recipe
  lifecycle; direct arbitrary extension code, network, secrets, and model
  effects are not part of this first acceptance.
- **Metaprogramming:** a descriptor version drives schema, documentation and
  validation. A deterministic repair path must prove the correction is a
  representation-only change, revalidate it, and fail closed for ambiguity
  or any change to permissions, costs, recipient, effects or intent. A
  revoked or stale personal recipe is never discoverable/executable.
- **Graph and profiling:** an agent obtains current, private impact/overlap and
  evidence-based test candidates before and after a change. Static declared
  or inferred edges must not masquerade as runtime observations; unknowns
  stay visible. Rank functions/operations by separately measured resource
  dimensions only; use a pinned, repeatable isolated workload and no user
  data. Formal reasoning about finite state invariants complements empirical
  tests but does not prove the entire deployed service.

These are the overnight implementation boundaries. Each PR must record what
was actually tested, what is synthetic, and what remains an integration or
rollout gate. No production modification, external data, or paid build is
required for the source changes.


### Overnight implementation receipt (2026-12-29)

These are open, review-ready pull requests as of the checkpoint. They are
not merged, released, or production acceptance evidence.

| Goal | Implementation | Evidence obtained | Remaining acceptance gate |
| --- | --- | --- | --- |
| BL-02 | [#333](https://github.com/rox-one/rox/pull/333): local Preview admission preflight, synthetic setup, human acceptance and cleanup runbook | 8 focused Python tests; Darwin correctly rejected by Linux admission; syntax checked | Run seeded, authenticated frontend/backend browser acceptance and cleanup on a suitable disposable Linux stack. |
| BL-09.3 | [#334](https://github.com/rox-one/rox/pull/334): private per-worktree machine-readable impact and overlap checkpoints before/after changes, revision binding, agent review/audit guidance | 3 CLI tests using small Git repositories and fixture graph CLI | Run the actual analyzer against this repository, measure candidate-test recall; normal CI unchanged. |
| BL-07.1 | [#335](https://github.com/rox-one/rox/pull/335) immutable owner recipe storage and activation, [#336](https://github.com/rox-one/rox/pull/336) gated next-turn discovery/execution, [#339](https://github.com/rox-one/rox/pull/339) human exact-version review and revoke UI | 10 isolated PostgreSQL-compatible SQL assertions; 9 isolated client assertions; scoped Rust and TypeScript metadata/type checks | Full repository builds, real PostgreSQL integration, browser/user E2E and authorization review. Runtime pilot defaults off; no ambient effects. |
| BL-06.1 | [#337](https://github.com/rox-one/rox/pull/337): exact-version, read-only Activity Board argument representation repair and single handler attempt with normal authorization | 6 isolated extracted Rust helper/entrypoint tests with real JSON Schema and fake adapters; formatting | Full crate/workspace regression and security review. No arbitrary repair, effects, scope, recipient, or intent changes. |
| BL-10 / RV-07–08 | [#338](https://github.com/rox-one/rox/pull/338): reproducible isolated PostgreSQL fan-out resource fixture and sanitized ranking | Six local PG16.13 trials, 144/144 sessions, no leftover slots, 4 ranking tests. 5-second vs 1-second sweep gave median 3.985 vs 7.916 sessions/s (~1.99× in this fixture). | Representative application/LLM/sandbox/external workloads, CPU/memory profiling and real top-resource rankings; do not extrapolate fixture speedup to production. |

Review the independent PRs against main; for recipes first land #335, then
retarget/rebase #336 onto main, then land it and retarget/rebase #339 onto
main. Review any conflicts with concurrent extension changes. Ordinary
required checks, full builds and gated product acceptance remain required.
No production configuration, release, merge, or paid CI was initiated by
this work. Use the existing RV acceptance criteria rather than treating an
isolated test or synthetic benchmark as full verification.
