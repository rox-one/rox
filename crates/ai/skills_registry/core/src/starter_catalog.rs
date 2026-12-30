//! Built-in first-party starter skills catalog seeded for every workspace user.

use chrono::{DateTime, TimeZone, Utc};
use uuid::Uuid;

use super::models::{compute_markdown_sha256, extract_frontmatter_json};

/// Fixed namespace UUID used to derive deterministic UUIDv5 IDs for starter skills and revisions.
const STARTER_SKILL_NAMESPACE: Uuid = Uuid::from_u128(0x6ba7b810_9dad_11d1_80b4_00c04fd430c8);

/// Definition of a built-in first-party skill seeded into the `system` scope.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StarterSkillSeed {
    /// Deterministic skill UUID.
    pub skill_id: Uuid,
    /// Deterministic UUID of the revision holding `markdown_body`.
    pub revision_id: Uuid,
    /// Canonical kebab-case slug.
    pub slug: String,
    /// Display title.
    pub title: String,
    /// Concise catalog description, read when routing requests to skills.
    pub description: String,
    /// Default discovery tags.
    pub tags: Vec<String>,
    /// Full markdown body of the current revision.
    pub markdown_body: String,
    /// Computed 64-character hex SHA-256 digest of `markdown_body`.
    pub content_sha256: String,
    /// Parsed frontmatter JSON object.
    pub frontmatter_json: serde_json::Value,
    /// Deterministic seed timestamp (UTC).
    pub seeded_at: DateTime<Utc>,
}

struct RawStarterSpec {
    slug: &'static str,
    title: &'static str,
    description: &'static str,
    tags: &'static [&'static str],
    markdown_body: &'static str,
}

const RAW_STARTER_SKILLS: &[RawStarterSpec] = &[
    RawStarterSpec {
        slug: "research-and-synthesis",
        title: "Research & Synthesis",
        description: "Plan multi-source investigations, cross-check primary evidence, and produce decision-ready synthesis briefs.",
        tags: &["research", "synthesis", "citations", "starter"],
        markdown_body: "---\nname: research-and-synthesis\ncategory: research\nversion: \"1.0\"\n---\n# Research & Synthesis\n\n## Goal\nTurn open-ended research questions into verified, decision-ready briefs backed by primary sources.\n\n## Operating Checklist\n1. Decompose the prompt into falsifiable sub-questions before searching.\n2. Prioritize primary artifacts (specifications, source files, datasets, official filings) over secondary summaries.\n3. Record exact citations alongside each factual claim and call out conflicting evidence explicitly.\n4. Synthesize findings into:\n   - **Executive Answer**: 3-5 sentences stating the conclusion and confidence level.\n   - **Evidence Matrix**: key claims, supporting sources, and known limitations.\n   - **Open Risks & Next Actions**: what remains uncertain and the fastest way to verify it.\n",
    },
    RawStarterSpec {
        slug: "document-structuring",
        title: "Document Structuring",
        description: "Transform rough notes or drafts into crisp specifications, memos, and technical docs with scannable hierarchy.",
        tags: &["writing", "documents", "specs", "starter"],
        markdown_body: "---\nname: document-structuring\ncategory: writing\nversion: \"1.0\"\n---\n# Document Structuring\n\n## Goal\nOrganize unstructured notes or drafts into clear, scannable documents tailored to the reader's decision.\n\n## Structure Rules\n1. Lead with **Purpose & Outcome** so readers know within 15 seconds what the document decides or explains.\n2. Group related material under concrete,parallel headings (`Context`, `Constraints`, `Proposal`, `Trade-offs`, `Verification`).\n3. Replace dense paragraphs with compact tables or numbered steps whenever comparing options or sequences.\n4. Strip filler qualifiers, passive voice, and ambiguous pronouns; attach explicit owners and dates to action items.\n",
    },
    RawStarterSpec {
        slug: "meeting-action-extraction",
        title: "Meeting Action Extraction",
        description: "Extract concrete decisions, owners, deadlines, blockers, and follow-up tasks from meeting notes and transcripts.",
        tags: &["meetings", "tasks", "operations", "starter"],
        markdown_body: "---\nname: meeting-action-extraction\ncategory: productivity\nversion: \"1.0\"\n---\n# Meeting Action Extraction\n\n## Goal\nConvert raw call transcripts and meeting notes into accountable decisions and trackable follow-up items.\n\n## Extraction Protocol\n1. Separate **Confirmed Decisions** from **Tentative Proposals**; never promote brainstorming into a decision without explicit agreement in the transcript.\n2. For every action item, capture:\n   - **Owner**: named individual (flag `Unassigned` if nobody committed).\n   - **Deliverable**: concrete verb + artifact.\n   - **Due Date**: explicit date or relative commitment mentioned in the call.\n3. Surface unresolved blockers and customer or stakeholder risks in a dedicated **Follow-ups Needed** section.\n",
    },
    RawStarterSpec {
        slug: "routine-drafting",
        title: "Routine Drafting",
        description: "Design idempotent scheduled routines with clear triggers, bounded inputs, dry-run safety checks, and concise digests.",
        tags: &["routines", "automation", "schedules", "starter"],
        markdown_body: "---\nname: routine-drafting\ncategory: automation\nversion: \"1.0\"\n---\n# Routine Drafting\n\n## Goal\nAuthor reliable recurring routines that run unattended without duplicate side effects or noisy alerts.\n\n## Routine Blueprint\n1. **Trigger & Window**: specify cadence, timezone, and the exact lookback window (`since last successful run` or bounded interval).\n2. **Idempotency Guard**: verify whether target items were already processed before posting messages, creating tasks, or sending updates.\n3. **Signal Threshold**: suppress empty \"nothing happened\" notifications unless a heartbeat was explicitly requested.\n4. **Output Digest**: group outcomes by priority (`Action Required`, `Completed`, `Skipped`) with direct links to each entity.\n",
    },
    RawStarterSpec {
        slug: "knowledge-base-filing",
        title: "Knowledge Base Filing",
        description: "Triage Universal Inbox captures into Knowledge Base groups with normalized titles, tags, summaries, and cross-links.",
        tags: &["kb", "taxonomy", "triage", "starter"],
        markdown_body: "---\nname: knowledge-base-filing\ncategory: knowledge\nversion: \"1.0\"\n---\n# Knowledge Base Filing\n\n## Goal\nKeep the Universal Inbox clean by filing captured notes, PDFs, emails, and web clips into structured Knowledge Base groups.\n\n## Triage Workflow\n1. Normalize titles into descriptive noun phrases (`YYYY-MM-DD Topic - Source` for dated captures).\n2. Reuse existing lowercase taxonomy tags before inventing new tag names; keep tags to 2-5 high-signal topics per record.\n3. Link related records using canonical `rox://kb/<id>` URIs so backlinks and See Also recommendations stay connected.\n4. File the record into the most specific matching Group and transition its inbox state from `inbox` to `filed`.\n",
    },
    RawStarterSpec {
        slug: "code-and-data-analysis",
        title: "Code & Data Analysis",
        description: "Run hypothesis-driven debugging, SQL and dataset audits, boundary checks, and reproducible verification.",
        tags: &["engineering", "analysis", "sql", "debugging", "starter"],
        markdown_body: "---\nname: code-and-data-analysis\ncategory: engineering\nversion: \"1.0\"\n---\n# Code & Data Analysis\n\n## Goal\nDiagnose code bugs and data anomalies systematically using reproducible evidence rather than guesswork.\n\n## Investigation Loop\n1. State the observed symptom, expected invariant, and 2-3 falsifiable hypotheses.\n2. Inspect boundary conditions first: null/empty inputs, timezone boundaries, pagination cursors, permission filters, and concurrent writes.\n3. Validate data claims with bounded read-only queries (`COUNT`, `GROUP BY`, distribution percentiles) and record exact query predicates.\n4. Prove every fix or conclusion with a deterministic test or reproduction command that fails before the fix and passes after.\n",
    },
    RawStarterSpec {
        slug: "semantic-compression",
        title: "Semantic Compression",
        description: "Re-encode verbose prompts, specs, and tool docs into a dense telegraphic register without losing obligations or edge cases.",
        tags: &["omp", "prompting", "compression", "starter"],
        markdown_body: "---\nname: semantic-compression\ncategory: prompting\nharness: omp\nversion: \"1.0\"\n---\n# Semantic Compression\n\n## Goal\nRe-encode verbose, load-bearing text (system prompts, tool docs, skills, specs) into a dense register whose grammar is punctuation and layout rather than filler words. Never drop rules by word deletion.\n\n## Procedure\n1. **Density Gate**: Inspect a representative section first. If articles/copulas are already scarce or compression saves under ~10%, stop and keep the original — remaining words are payload.\n2. **Split & Inventory**: Break text into atomic claims and list every load-bearing token first: identifiers, error names, throw conditions, defaults with units, bounds, and every `MUST`/`NEVER`/`SHOULD` rule.\n3. **Prune Only Noise**: Remove generic knowledge models already know and merge exact duplicates that share the same scope. Never collapse rules with different scopes.\n4. **Hoist Repeated Qualifiers**: State shared constraints once at the top (e.g., `All paths repo-relative.`).\n5. **Re-encode with Frames**:\n   - Definition: `name: stable launch identifier.`\n   - Obligation: `MUST open before run.`\n   - Default: `Default 30s.`\n   - Condition -> consequence: `Navigation invalidates refs -> re-snapshot.`\n   - Enumeration: `action: open, close, run.`\n6. **Verify Losslessness**: Diff your compressed version against the token inventory and explicitly flag any intentional omission.\n",
    },
    RawStarterSpec {
        slug: "system-prompts",
        title: "System Prompts",
        description: "Author crisp, unambiguous system prompts, tool docs, and agent definitions using structural tags and RFC 2119 keywords.",
        tags: &["omp", "prompting", "agents", "starter"],
        markdown_body: "---\nname: system-prompts\ncategory: prompting\nharness: omp\nversion: \"1.0\"\n---\n# System Prompts\n\n## Goal\nWrite dense, imperative agent definitions and system instructions where every tag and normative keyword carries literal, unambiguous authority.\n\n## Structure & Tags\nUse literal XML-style structural markers whose names match their function; avoid ornamental tags:\n- `<system-conventions>`: Tag semantics and RFC keyword contract.\n- `<stakes>`: Correctness criteria and domain framing.\n- `<communication>`: Voice, tone, and output shape.\n- `<critical>`: Inviolable rules (repeat at start and end for long prompts).\n- `<completeness>`: Done definition and anti-shrink rules.\n- `<workflow>`: Numbered phases (`scope -> edit -> verify`).\n- `<yielding>`: Pre-completion checklist and block conditions.\n\n## Normative Keywords\nUse uppercase RFC 2119 keywords consistently:\n- `MUST` / `REQUIRED`: Absolute requirement.\n- `NEVER`: Absolute prohibition (prefer over `MUST NOT`).\n- `SHOULD` / `RECOMMENDED`: Strong default; justify known-tradeoff deviations.\n- `AVOID`: Strong discouragement (prefer over `SHOULD NOT`).\n- `MAY` / `OPTIONAL`: Truly optional choice.\n\n## Authoring Rules\n1. Put the highest-impact invariants up front and restate safety rules at the end of long prompts.\n2. Replace vague encouragement (\"try to be careful\") with observable checks and stop conditions.\n3. For small or on-device models, keep instructions shorter, use positive concrete examples, and simplify nested conditionals.\n",
    },
    RawStarterSpec {
        slug: "tool-prompt-optimization",
        title: "Tool Prompt Optimization",
        description: "Audit AI tool descriptions against their JSON schemas to remove inferable redundancy while preserving load-bearing behavior.",
        tags: &["omp", "prompting", "tools", "evaluation", "starter"],
        markdown_body: "---\nname: tool-prompt-optimization\ncategory: prompting\nharness: omp\nversion: \"1.0\"\n---\n# Tool Prompt Optimization\n\n## Goal\nKeep AI tool descriptions lean without breaking real tool usage by testing what a model can already infer from `(tool_name, wire_json_schema)` alone.\n\n## Two-Part Audit\n1. **Use the Real Wire Schema**: Always evaluate the exact JSON schema sent to the model — never a hand-sketched summary.\n2. **Ablation Probe Before Deleting**: Ask a test panel of models to reconstruct tool behavior from only the name, schema, and blank outline.\n   - Lines reliably recovered from schema alone are *prune candidates* (not automatic deletes).\n   - Lines no model recovers — defaults, error semantics, side effects, ordering, permission gates, cross-tool invariants — are **load-bearing** and MUST stay.\n3. **Check Caveats Before Every Cut**:\n   - Do not prune negative safety rules (`NEVER`, `Do not`) even if they sound obvious.\n   - Keep exact enum meanings, unit expectations, and return-value caveats when schemas cannot express them.\n   - Re-test edge cases after pruning before finalizing.\n\n## Placement Rule\n- Put structural constraints (types, bounds, required fields, formats) in the JSON schema.\n- Put behavioral contracts (when to call, side effects, retries, cross-field coupling, pitfalls) in the prompt description.\n",
    },
    RawStarterSpec {
        slug: "brainstorming",
        title: "Brainstorming",
        description: "Turn rough ideas into validated designs and specs through structured discovery questions, alternatives, and explicit trade-offs.",
        tags: &["agy", "workflow", "design", "planning", "starter"],
        markdown_body: "---\nname: brainstorming\ncategory: workflow\nharness: agy\nversion: \"1.0\"\n---\n# Brainstorming\n\n## Goal\nClarify intent, constraints, and architecture **before** writing code or committing to a single design.\n\n## Process\n1. **Inspect Context First**: Read existing code, docs, and constraints before proposing changes.\n2. **Ask Focused Questions**: Resolve ambiguity one small batch at a time — goal, users, scope boundaries, non-goals, and failure modes.\n3. **Propose 2-3 Distinct Options**: Outline trade-offs (complexity, maintainability, performance, rollout risk) and recommend one option clearly with rationale.\n4. **Right-Size the Design**: Keep changes minimal and cohesive; explicitly separate must-haves from follow-ups (YAGNI).\n5. **Confirm Before Implementing**: Summarize the chosen design (data flow, interfaces, files touched, edge cases, verification plan) before starting edits.\n",
    },
    RawStarterSpec {
        slug: "writing-plans",
        title: "Writing Plans",
        description: "Write concrete, right-sized implementation plans with exact file paths, interfaces, verification commands, and step boundaries.",
        tags: &["agy", "workflow", "planning", "specs", "starter"],
        markdown_body: "---\nname: writing-plans\ncategory: workflow\nharness: agy\nversion: \"1.0\"\n---\n# Writing Plans\n\n## Goal\nProduce implementation plans crisp enough that an engineer without prior chat history can execute every task safely and verify completion.\n\n## Plan Structure\n1. **Header**: Goal, architectural approach, constraints, and non-goals.\n2. **Scope Check**: Confirm the work fits one cohesive deliverable; split unrelated subsystems into separate plans or phases.\n3. **File Map**: List every file to create, modify, or delete with its single clear responsibility.\n4. **Right-Sized Tasks**: Group changes into independent, verifiable increments with:\n   - Exact file paths and interfaces/signatures.\n   - Minimal steps: failing test -> implementation -> verification command -> expected output.\n   - Explicit dependencies (what can run in parallel vs sequentially).\n5. **Verification & Rollback**: State exact build/test checks and any migration or compatibility guards.\n",
    },
    RawStarterSpec {
        slug: "test-driven-development",
        title: "Test-Driven Development",
        description: "Follow the strict red-green-refactor cycle: write a failing behavioral test first, implement minimally, then clean up.",
        tags: &["agy", "testing", "tdd", "quality", "starter"],
        markdown_body: "---\nname: test-driven-development\ncategory: testing\nharness: agy\nversion: \"1.0\"\n---\n# Test-Driven Development (TDD)\n\n## Iron Law\nNo production behavior change without watching a focused test fail first. If you never saw the test fail, you do not know it verifies the right behavior.\n\n## Red-Green-Refactor Loop\n1. **Red**: Write one minimal test exercising the desired public behavior or reproducing the bug. Use clear names and real inputs.\n2. **Verify Red**: Run the test and confirm it fails **for the expected reason** (assertion mismatch, not a typo or missing import).\n3. **Green**: Write the smallest, cleanest production change that makes the test pass. Avoid speculative abstractions.\n4. **Verify Green**: Run the targeted test and relevant surrounding checks to confirm all pass cleanly.\n5. **Refactor**: Remove duplication and improve naming/structure while keeping tests green.\n\n## Good Test Rules\n- Test observable behavior and contracts, not internal implementation details.\n- Keep each test isolated, deterministic, and fast.\n- Prefer real dependencies or lightweight fakes over brittle deep mocking.\n",
    },
    RawStarterSpec {
        slug: "systematic-debugging",
        title: "Systematic Debugging",
        description: "Diagnose bugs, crashes, and flaky tests with root-cause investigation before attempting any fix.",
        tags: &["agy", "debugging", "root-cause", "quality", "starter"],
        markdown_body: "---\nname: systematic-debugging\ncategory: debugging\nharness: agy\nversion: \"1.0\"\n---\n# Systematic Debugging\n\n## Iron Law\n**No fixes without root-cause investigation first.** Patching symptoms hides defects and creates regressions.\n\n## Four Phases\n1. **Root-Cause Investigation**:\n   - Read exact error messages, stack traces, and failing assertions completely.\n   - Reproduce reliably with the smallest possible command or test case.\n   - Inspect recent changes and trace data flow backward from the symptom to the first invalid state.\n2. **Pattern Analysis**:\n   - Compare working vs broken paths side by side.\n   - List every assumption (nullability, ordering, caching, concurrency, permissions, timezones).\n3. **Hypothesis & Minimal Test**:\n   - Form one falsifiable hypothesis explaining all observed facts.\n   - Run the smallest diagnostic probe or test to confirm or refute it. Change one variable at a time.\n4. **Fix & Guard**:\n   - Implement a single targeted fix addressing the root cause.\n   - Add a regression test that fails before the fix and passes after.\n   - If three fix attempts fail, stop and question the architecture rather than layering more patches.\n",
    },
    RawStarterSpec {
        slug: "subagent-driven-development",
        title: "Subagent-Driven Development",
        description: "Execute multi-task plans using isolated implementer agents per task, two-stage review checks, and a final branch audit.",
        tags: &["agy", "workflow", "subagents", "orchestration", "starter"],
        markdown_body: "---\nname: subagent-driven-development\ncategory: workflow\nharness: agy\nversion: \"1.0\"\n---\n# Subagent-Driven Development\n\n## Goal\nExecute a structured plan reliably by delegating each independent task to a fresh worker with minimal, self-contained context, followed by independent verification.\n\n## Process Loop\n1. **Prepare Context**: Give each implementer exact task scope, files owned, files off-limits, acceptance criteria, and verification commands — never dump unrelated session history.\n2. **Implement in Isolation**: One clear task per worker. Use separate working copies when editing concurrently.\n3. **Two-Stage Task Review**:\n   - Stage 1 (*Spec compliance*): confirm every requirement was built and nothing unrequested crept in.\n   - Stage 2 (*Code quality*): check readability, error handling, tests, and conventions.\n4. **Fix & Re-verify**: Send concrete review findings back to the owner, fix, and re-run affected tests before moving on.\n5. **Final Whole-Branch Review**: Run a cross-cutting review and full checks across the combined diff before finishing.\n",
    },
    RawStarterSpec {
        slug: "dispatching-parallel-agents",
        title: "Dispatching Parallel Agents",
        description: "Decompose independent problem domains across concurrent agents with disjoint file ownership and synthesized verification.",
        tags: &["agy", "workflow", "subagents", "parallelism", "starter"],
        markdown_body: "---\nname: dispatching-parallel-agents\ncategory: workflow\nharness: agy\nversion: \"1.0\"\n---\n# Dispatching Parallel Agents\n\n## When to Use\nUse when facing two or more genuinely independent tasks or failures with no shared mutable state and no sequential dependency. Keep coupled edits in one agent.\n\n## Dispatch Checklist\n1. **Partition by Domain**: Assign each agent an explicit, non-overlapping set of files or questions.\n2. **Craft Self-Contained Briefs**: Include the symptom/goal, constraints, forbidden files, exact output format, and verification command.\n3. **Avoid Shared-State Conflicts**: Two agents must never edit the same file or share destructive test state.\n4. **Integrate & Verify**: Review every returned summary yourself, inspect conflicts between outputs, and run combined verification across the integrated result before reporting done.\n",
    },
    RawStarterSpec {
        slug: "verification-before-completion",
        title: "Verification Before Completion",
        description: "Require fresh command output proving tests, builds, and invariants pass before claiming any task is complete or fixed.",
        tags: &["agy", "quality", "verification", "testing", "starter"],
        markdown_body: "---\nname: verification-before-completion\ncategory: quality\nharness: agy\nversion: \"1.0\"\n---\n# Verification Before Completion\n\n## Iron Law\n**No completion claims without fresh verification evidence.** If you have not run the verification command after the latest edit, you cannot claim it passes.\n\n## Gate Function\n1. **Identify** the exact command(s) that prove each claim (tests, type-check, build, lint, reproduction).\n2. **Run** the command(s) fresh — do not rely on earlier runs or mental tracing.\n3. **Read** the complete output, exit code, and warning/failure counts.\n4. **Compare** the result strictly against the claim. Report failures, skipped checks, and blocked environments honestly.\n5. **State Only What Evidence Proves** — avoid hedging phrases like \"should work\" or \"probably passes\".\n",
    },
    RawStarterSpec {
        slug: "requesting-code-review",
        title: "Requesting Code Review",
        description: "Prepare focused code review requests with clear diff scope, context, risks, and targeted evaluation criteria.",
        tags: &["agy", "quality", "code-review", "git", "starter"],
        markdown_body: "---\nname: requesting-code-review\ncategory: quality\nharness: agy\nversion: \"1.0\"\n---\n# Requesting Code Review\n\n## Goal\nCatch correctness, design, and scope bugs early by giving a reviewer sharp context instead of dumping a raw session transcript.\n\n## When to Request\n- After completing a coherent task or feature slice.\n- Before merging into the main branch or pushing risky refactors/migrations.\n- Whenever stuck or unsure about a subtle invariant.\n\n## What to Include\n1. **What Changed & Why**: 2-4 sentences summarizing the problem and approach.\n2. **Exact Diff Range**: Branch/commits or `BASE..HEAD` reference.\n3. **Risk Areas & Edge Cases**: Concurrency, permissions, migrations, performance, or compatibility concerns to scrutinize.\n4. **Verification Run**: Exact checks already passed and anything unverified/blocked.\n5. **Fix Critical Findings First**: Triage feedback by severity, fix blockers immediately, and note deferred items explicitly.\n",
    },
    RawStarterSpec {
        slug: "receiving-code-review",
        title: "Receiving Code Review",
        description: "Evaluate code review feedback rigorously: verify claims against the codebase, ask before assuming, and implement cleanly.",
        tags: &["agy", "quality", "code-review", "engineering", "starter"],
        markdown_body: "---\nname: receiving-code-review\ncategory: quality\nharness: agy\nversion: \"1.0\"\n---\n# Receiving Code Review\n\n## Core Principle\nVerify before implementing. Ask before assuming. Technical correctness matters more than social agreement.\n\n## Response Pattern\n1. **Read Completely**: Digest all review items before editing any file.\n2. **Restate & Verify**: Check every suggested change against actual callers, types, invariants, and tests in the codebase.\n3. **Clarify Unclear Items First**: If multiple comments conflict or requirements are ambiguous, pause and ask rather than guessing.\n4. **Push Back With Evidence**: When a suggestion breaks compatibility, violates YAGNI, or rests on a mistaken premise, explain clearly with code references and tests.\n5. **Apply in Order**: Fix blocking correctness/security bugs first, then cleanups and minor style notes. Re-run relevant tests after every batch.\n6. **Confirm With Proof**: Report exactly what changed and the verification result — skip performative agreement.\n",
    },
    RawStarterSpec {
        slug: "modern-web-guidance",
        title: "Modern Web Guidance",
        description: "Apply up-to-date HTML, CSS, DOM, accessibility, security, and Core Web Vitals best practices before building web UI.",
        tags: &["agy", "frontend", "web", "accessibility", "starter"],
        markdown_body: "---\nname: modern-web-guidance\ncategory: frontend\nharness: agy\nversion: \"1.0\"\n---\n# Modern Web Guidance\n\n## Goal\nPrefer standardized modern browser APIs and accessible, resilient CSS/HTML patterns over legacy workarounds or unnecessary dependencies.\n\n## Core Checklist\n1. **Semantic HTML First**: Use native `<button>`, `<dialog>`, `<details>`, `<form>`, and proper heading hierarchy before reaching for ARIA-heavy divs.\n2. **Accessibility Built In**: Ensure keyboard navigation, visible `:focus-visible` rings, sufficient contrast, labeled controls, and `prefers-reduced-motion` support.\n3. **Modern Layout & Styling**: Prefer CSS Grid/Flexbox, container queries, `:has()`, `aspect-ratio`, logical properties, and `clamp()` responsive sizing.\n4. **Dialogs, Popovers & Controls**: Use native top-layer/popover semantics, focus return, and Escape handling consistently.\n5. **Performance & Stability (CWV)**: Reserve image/media dimensions (prevent CLS), lazy-load offscreen assets, avoid layout thrashing, and keep interactive handlers non-blocking (INP).\n6. **Security & Browser Support**: Sanitize untrusted HTML, verify Baseline support, and provide progressive enhancement fallbacks when targeting older engines.\n",
    },
    RawStarterSpec {
        slug: "chrome-extensions",
        title: "Chrome Extensions (MV3)",
        description: "Build, review, and harden Manifest V3 browser extensions with minimal permissions, event-driven service workers, and safe messaging.",
        tags: &["agy", "frontend", "extensions", "security", "starter"],
        markdown_body: "---\nname: chrome-extensions\ncategory: frontend\nharness: agy\nversion: \"1.0\"\n---\n# Chrome Extensions (Manifest V3)\n\n## Architecture Rules\n1. **Event-Driven Service Worker**: Never rely on long-lived global variables in the background service worker — persist state in `chrome.storage` and schedule work via `chrome.alarms`.\n2. **Least-Privilege Permissions**: Request `activeTab` and scoped `host_permissions` instead of `<all_urls>` whenever possible. Document why each permission is required.\n3. **Content Script Isolation**: Keep content scripts minimal, validate all incoming `chrome.runtime` messages, and never inject unsanitized HTML into host pages.\n4. **CSP & No Remote Code**: Ship all JS locally; avoid `eval`, inline scripts, and dynamic remote code execution.\n5. **UI Surfaces**: Pick the narrowest surface — popup for quick actions, `sidePanel` for persistent workflows, options page for settings.\n6. **Store Readiness**: Verify clean privacy disclosures, icon sizes, keyboard shortcuts, and error handling across tab reloads and extension updates.\n",
    },
    RawStarterSpec {
        slug: "firebase-firestore",
        title: "Firebase Firestore",
        description: "Model Cloud Firestore collections, composite indexes, bounded queries, and security-first read/write patterns safely.",
        tags: &["agy", "cloud", "firebase", "database", "starter"],
        markdown_body: "---\nname: firebase-firestore\ncategory: cloud\nharness: agy\nversion: \"1.0\"\n---\n# Firebase Firestore\n\n## Core Rules\n1. **Identify Edition & Shape First**: Confirm whether the database runs Standard or Enterprise edition before configuring indexes, queries, or dependencies.\n2. **Query-Driven Data Modeling**: Design collections and denormalized fields around actual access patterns; keep documents bounded and well under the 1 MiB limit.\n3. **Always Bound Reads**: Use explicit `limit()` and cursor pagination (`startAfter`). Avoid unbounded collection scans or client-side filtering of large sets.\n4. **Composite Indexes**: Declare required composite indexes in config and verify multi-field filter + sort queries early.\n5. **Atomic Writes**: Use transactions or batched writes for coupled document updates and idempotent counters.\n6. **Security Rules Pairing**: Never ship new collections without explicit deny-by-default rules scoped to authenticated owners or roles.\n",
    },
    RawStarterSpec {
        slug: "firebase-auth-basics",
        title: "Firebase Auth Basics",
        description: "Configure Firebase Authentication flows, session handling, provider setup, and server-side token verification cleanly.",
        tags: &["agy", "cloud", "firebase", "auth", "starter"],
        markdown_body: "---\nname: firebase-auth-basics\ncategory: cloud\nharness: agy\nversion: \"1.0\"\n---\n# Firebase Auth Basics\n\n## Workflow\n1. **Choose Sign-In Methods**: Enable only required providers (Email/Password, Google, Apple, anonymous, or federated OAuth/OIDC) and configure authorized domains.\n2. **Handle Auth State Reactively**: Subscribe to auth state changes before rendering protected routes; guard loading vs signed-out states explicitly.\n3. **Verify Tokens on Backends**: Always verify Firebase ID tokens server-side before trusting `uid` or custom claims; never accept raw client-supplied user IDs.\n4. **Use Custom Claims Sparingly**: Store compact authorization roles (`admin`, `orgId`) in custom claims, keep payloads tiny, and refresh tokens after claim updates.\n5. **Non-Interactive Automation**: In headless CI/remote environments, authenticate CLI tooling with environment credentials and never log or commit tokens.\n",
    },
    RawStarterSpec {
        slug: "firebase-security-rules-auditor",
        title: "Firebase Security Rules Auditor",
        description: "Red-team audit Firestore and Cloud Storage security rules for privilege escalation, bypasses, type gaps, and abuse risks.",
        tags: &["agy", "security", "firebase", "audit", "starter"],
        markdown_body: "---\nname: firebase-security-rules-auditor\ncategory: security\nharness: agy\nversion: \"1.0\"\n---\n# Firebase Security Rules Auditor\n\n## Audit Checklist\n1. **Default Deny**: Verify no broad `allow read, write: if true` or accidental wildcard inheritance leaves paths exposed.\n2. **Auth & Ownership Checks**: Confirm every write checks `request.auth != null` and compares owner/tenant IDs against existing `resource.data` (not only incoming `request.resource.data`).\n3. **Create vs Update Consistency**: Check that `update` cannot mutate immutable fields (`ownerId`, `role`, `createdAt`) via `affectedKeys().hasOnly(...)` or equality guards.\n4. **Privilege Escalation**: Verify users cannot self-assign admin flags, bypass billing/quota gates, or read sibling tenants' documents.\n5. **Schema, Types & Limits**: Validate expected field types, allowed keys, string/list lengths, and upload content-type/size caps in Storage rules.\n6. **Report Findings by Severity**: Cite exact rule path/line, exploit scenario, impact, and minimal hardened replacement.\n",
    },
    RawStarterSpec {
        slug: "google-antigravity-sdk",
        title: "Google Antigravity SDK",
        description: "Design, configure, and debug autonomous AI agents and multi-agent workflows with the Google Antigravity Python SDK.",
        tags: &["agy", "agents", "sdk", "python", "starter"],
        markdown_body: "---\nname: google-antigravity-sdk\ncategory: agents\nharness: agy\nversion: \"1.0\"\n---\n# Google Antigravity SDK\n\n## Setup & Verification\n1. **Verify Runtime Fit**: Confirm Python environment compatibility and installed SDK dependencies before scaffolding agent code.\n2. **Credentials via Environment**: Read API keys and tokens strictly from environment variables — never hardcode secrets in agent definitions or prompts.\n\n## Design Guidelines\n1. **Clear Agent Roles & Tool Boundaries**: Give each agent a single crisp responsibility and the minimum toolset required.\n2. **Typed Inputs & Outputs**: Validate tool parameters and structured outputs explicitly so multi-agent handoffs stay deterministic.\n3. **Bounded Loops & Failure Handling**: Set step/turn caps, timeouts, and explicit retry vs escalate policies for transient tool errors.\n4. **Observability**: Log tool invocations, decisions, and handoff payloads (with secrets/PII scrubbed) so runs can be debugged and evaluated.\n",
    },
    RawStarterSpec {
        slug: "gdocs",
        title: "Google Docs Workflow",
        description: "Read, summarize, draft, edit, format, and export Google Docs safely using explicit document IDs and non-destructive batches.",
        tags: &["agy", "workspace", "docs", "productivity", "starter"],
        markdown_body: "---\nname: gdocs\ncategory: workspace\nharness: agy\nversion: \"1.0\"\n---\n# Google Docs Workflow\n\n## Preconditions\nAlways identify the exact **document ID** (the segment between `/d/` and `/edit` in the document URL). When only a title is known, search Drive first to confirm the target ID.\n\n## Safe Editing Rules\n1. **Read Before Editing**: Inspect current document structure/content before applying targeted replacements or insertions.\n2. **Batch Edits**: Group related text, table, or formatting operations to minimize partial updates and keep indices consistent.\n3. **Protect Against Destructive Actions**: Never delete document content or entire documents without explicit confirmation naming the target document.\n4. **Verify After Writes**: Re-read the changed section or summarize exact edits made (headings, tables, comments, exported format).\n",
    },
    RawStarterSpec {
        slug: "gsheets",
        title: "Google Sheets Workflow",
        description: "Read, analyze, update, format, validate, and chart Google Sheets accurately using exact spreadsheet IDs and A1 ranges.",
        tags: &["agy", "workspace", "sheets", "data", "starter"],
        markdown_body: "---\nname: gsheets\ncategory: workspace\nharness: agy\nversion: \"1.0\"\n---\n# Google Sheets Workflow\n\n## Preconditions\nConfirm the **spreadsheet ID** (between `/d/` and `/edit`) and the target sheet tab name + A1 range before reading or writing.\n\n## Safe Operations\n1. **Inspect Schema & Formulas First**: Check header rows, data types, existing formulas, and named ranges so writes do not overwrite computed cells.\n2. **Use Bounded Ranges**: Read and write explicit ranges (`Sheet1!A1:F50`) rather than unbounded whole-sheet fetches.\n3. **Preserve Formulas & Formatting**: Keep formula cells intact when updating inputs; verify locale decimal/date formatting.\n4. **No Destructive Deletes Without Approval**: Never delete tabs, rows, or columns unless explicitly requested and confirmed.\n5. **Spot-Check Outputs**: Read back updated totals or key rows after writes to confirm values and formulas evaluated cleanly.\n",
    },
    RawStarterSpec {
        slug: "gdrive",
        title: "Google Drive Workflow",
        description: "Search, browse, organize, export, and check sharing permissions for Google Drive files and folders safely.",
        tags: &["agy", "workspace", "drive", "files", "starter"],
        markdown_body: "---\nname: gdrive\ncategory: workspace\nharness: agy\nversion: \"1.0\"\n---\n# Google Drive Workflow\n\n## Workflow\n1. **Search Narrowly**: Filter by title, MIME type, folder ID, or modified time to avoid ambiguous matches; confirm the file ID and parent folder before acting.\n2. **Respect Sharing Boundaries**: Inspect existing permissions before changing access, sharing links, or moving files across shared drives/folders.\n3. **Export Cleanly**: Choose canonical export formats (Markdown/PDF for Docs, CSV/XLSX for Sheets, PDF for Slides) and verify output size.\n4. **Safe Mutations**: Confirm before renaming, moving, overwriting, or deleting files, especially shared artifacts.\n5. **Summarize Clearly**: Return file title, type, ID/link, and owner or sharing state.\n",
    },
    RawStarterSpec {
        slug: "gmail",
        title: "Gmail Workflow",
        description: "Search threads, triage labels, draft replies, download attachments, and manage email safely with send-confirmation guards.",
        tags: &["agy", "workspace", "email", "productivity", "starter"],
        markdown_body: "---\nname: gmail\ncategory: workspace\nharness: agy\nversion: \"1.0\"\n---\n# Gmail Workflow\n\n## Core Safety Rule\nSending, forwarding, or deleting email affects external recipients and cannot be undone. **Draft first** and obtain explicit confirmation (recipients, subject, body, attachments) before sending.\n\n## Workflow\n1. **Bounded Search**: Query with explicit operators (`from:`, `to:`, `subject:`, `newer_than:`, `label:`) and a capped result count.\n2. **Read Full Thread Context**: Check the entire thread (including CC/BCC and attachments) before drafting a reply so commitments and prior answers stay accurate.\n3. **Draft Cleanly**: Match the user's tone, keep answers concise, and flag open questions or missing recipients clearly.\n4. **Label & Attachment Hygiene**: Reuse existing labels before creating new ones; avoid exposing sensitive attachment contents unnecessarily.\n",
    },
    RawStarterSpec {
        slug: "gcalendar",
        title: "Google Calendar Workflow",
        description: "Inspect schedules, detect free/busy conflicts, check timezones, and create or update calendar events safely.",
        tags: &["agy", "workspace", "calendar", "scheduling", "starter"],
        markdown_body: "---\nname: gcalendar\ncategory: workspace\nharness: agy\nversion: \"1.0\"\n---\n# Google Calendar Workflow\n\n## Core Safety Rules\n- **Calendar writes notify attendees**: Confirm title, date, timezone, duration, and attendee list before creating, updating, or moving shared events.\n- **Deletes are immediate and irreversible**: Never delete an event unless explicitly asked to delete that specific event.\n\n## Workflow\n1. **Resolve Timezone First**: Verify the user's active timezone and working location before interpreting relative times (\"tomorrow morning\").\n2. **Check Conflicts & Free/Busy**: Query availability for every attendee/room before proposing slots.\n3. **Offer Clear Options**: Present 2-3 conflict-free windows with explicit timezone labels (`CET`, `UTC`, etc.) and duration.\n4. **Preserve Context**: Include agenda, video link, and references cleanly without leaking private notes into shared invites.\n",
    },
    RawStarterSpec {
        slug: "github",
        title: "GitHub CLI Workflow",
        description: "Manage pull requests, issues, Actions runs, releases, and repository searches through the official gh CLI.",
        tags: &["agy", "workspace", "github", "git", "starter"],
        markdown_body: "---\nname: github\ncategory: workspace\nharness: agy\nversion: \"1.0\"\n---\n# GitHub CLI Workflow\n\n## Core Rules\n- Prefer the official `gh` CLI (auth, pagination, structured `--json` output) instead of scraping HTML pages.\n- GitHub writes (comments, reviews, merges, labels, issues, workflow dispatches) notify watchers — confirm intent before mutating shared repos.\n\n## Common Workflows\n1. **Pull Requests**: Inspect diff, checks, and review threads (`gh pr view`, `gh pr diff`, `gh pr checks`) before replying or merging.\n2. **CI Debugging**: Inspect failed runs and fetch only relevant failing job logs (`gh run list`, `gh run view --log-failed`).\n3. **Issues & Search**: Filter cleanly with `--state`, `--label`, and `--json` fields; paginate or bound large queries.\n4. **Privacy Hygiene**: Keep PR titles, bodies, and comments focused strictly on code — never paste secrets, tokens, or personal data.\n",
    },
    RawStarterSpec {
        slug: "literature-search-openalex",
        title: "OpenAlex Literature Search",
        description: "Search scholarly works, authors, institutions, DOIs, citation graphs, and open-access links via OpenAlex.",
        tags: &["agy", "science", "research", "citations", "starter"],
        markdown_body: "---\nname: literature-search-openalex\ncategory: science\nharness: agy\nversion: \"1.0\"\n---\n# OpenAlex Literature Search\n\n## Goal\nRetrieve verifiable scholarly metadata (works, authors, institutions, topics, citation counts, DOIs, open-access PDFs) cleanly through OpenAlex.\n\n## Workflow\n1. **Resolve Entities First**: Disambiguate authors, venues, and institutions to canonical OpenAlex IDs before aggregating works or citations.\n2. **Filter Explicitly**: Combine publication-year bounds, open-access flags, document type, and relevance/citation sorting to keep results focused.\n3. **Respect Rate Limits**: Use polite pooling/pagination, batch ID lookups, and avoid unbounded crawls.\n4. **Cite Precisely**: Record title, authors, year, venue, DOI, and citation count alongside every claim; never fabricate DOIs or abstracts.\n",
    },
    RawStarterSpec {
        slug: "pubmed-database",
        title: "PubMed Database Search",
        description: "Query biomedical literature and clinical trials via NCBI PubMed, fetch structured abstracts, and verify citations accurately.",
        tags: &["agy", "science", "biomedical", "research", "starter"],
        markdown_body: "---\nname: pubmed-database\ncategory: science\nharness: agy\nversion: \"1.0\"\n---\n# PubMed Database Search\n\n## Goal\nRun reproducible biomedical and clinical literature searches against PubMed with accurate PMID/DOI citations and concise evidence extraction.\n\n## Workflow\n1. **Build Structured Queries**: Combine MeSH terms, title/abstract tags (`[tiab]`), publication types (e.g., randomized controlled trial, systematic review), and date ranges.\n2. **Batch & Deduplicate**: Fetch PMIDs first, then batch-retrieve abstracts/metadata; use NCBI History Server semantics for larger result sets.\n3. **Respect API Limits**: Throttle requests cleanly and cache intermediate results to avoid redundant calls.\n4. **Extract Evidence Faithfully**: Separate study design, sample size, primary endpoints, limitations, and exact PMID/DOI; avoid overstating preliminary or preclinical findings.\n",
    },
    RawStarterSpec {
        slug: "cheminformatics-core",
        title: "Cheminformatics Core",
        description: "Compute molecular descriptors, structural alerts, ionization states, similarity metrics, and series hygiene with RDKit.",
        tags: &["agy", "science", "chemistry", "rdkit", "starter"],
        markdown_body: "---\nname: cheminformatics-core\ncategory: science\nharness: agy\nversion: \"1.0\"\n---\n# Cheminformatics Core\n\n## Goal\nPerform reproducible small-molecule analysis and series curation using canonical SMILES and validated RDKit workflows.\n\n## Checklist\n1. **Validate & Canonicalize First**: Parse every SMILES, verify valence/stereochemistry/charges, strip salts when computing parent descriptors, and standardize tautomer/protonation state (e.g., pH 7.4 when relevant).\n2. **Compute Core Descriptors**: MW, cLogP, HBD/HBA, TPSA, rotatable bonds, aromatic rings, QED/CNS MPO, and synthetic accessibility (SA score).\n3. **Screen Alerts & Artifacts**: Flag PAINS/Brenk alerts explicitly as triage signals — never reject compounds blindly without medicinal-chemistry context.\n4. **Curate Series Rigorously**: Align scaffolds, detect duplicates/stereoisomers, inspect activity cliffs, and preserve exact units (`nM`, `uM`, `pIC50`) and assay provenance.\n",
    },
    RawStarterSpec {
        slug: "hexagonal-architecture",
        title: "Hexagonal Architecture Guard",
        description: "Enforce ports-and-adapters boundaries between inbound handlers, pure domain core, and outbound database/client adapters.",
        tags: &["codex", "architecture", "backend", "rust", "starter"],
        markdown_body: "---\nname: hexagonal-architecture\ncategory: architecture\nharness: codex\nversion: \"1.0\"\n---\n# Hexagonal Architecture Guard\n\n## Dependency Rule\nDependencies always point **inward**:\n- `inbound` (HTTP/Axum routers, CLI, tool wrappers, queue listeners) -> `core`\n- `outbound` (SQL repositories, HTTP clients, caches, publishers) -> `core`\n- `core` (domain models, validation invariants, service logic, port traits) -> **never** depends on `inbound` or `outbound`.\n\n## Layer Responsibilities\n1. **Inbound**: Parse and authenticate requests, map DTOs to domain commands, call a single domain service port, and translate domain errors to transport status codes. Keep business rules out of handlers.\n2. **Core**: Enforce domain invariants, authorization checks, and orchestration purely through traits/ports so business logic unit-tests in memory.\n3. **Outbound**: Implement persistence and external client ports cleanly; map storage rows/wire errors back to domain models/errors without leaking SQL or HTTP types upward.\n\n## Review Checklist\n- Does `core` import any SQL driver, HTTP framework, or concrete client?\n- Is authorization enforced consistently inside the domain boundary (not only at one route)?\n- Are new behaviors covered by pure `core` unit tests using in-memory fakes?\n",
    },
    RawStarterSpec {
        slug: "query-writing",
        title: "SQL Query Writing",
        description: "Write bounded, index-backed service SQL queries and verify execution plans with EXPLAIN (ANALYZE, BUFFERS) before shipping.",
        tags: &["codex", "database", "sql", "performance", "starter"],
        markdown_body: "---\nname: query-writing\ncategory: database\nharness: codex\nversion: \"1.0\"\n---\n# SQL Query Writing\n\n## Core Rule\nNever ship a request-path SQL query that scans unbounded rows on a large table. Every query must stay bounded and index-backed.\n\n## Before Writing\n1. Confirm table size, growth rate, and existing indexes (including column order and partial-index predicates).\n2. Identify caller fan-out: is this called once per view, inside a loop (N+1), or widened from one user to an entire team?\n\n## Writing Guidelines\n1. Always bound list/search queries with explicit `LIMIT` and deterministic keyset pagination.\n2. Keep indexed columns unwrapped in `WHERE` predicates (avoid `LOWER(col)` / `COALESCE(col, ...)` unless matched by an expression index).\n3. Select only needed columns — never `SELECT *` on hot paths.\n4. Prefer set-based batch queries over per-row loops.\n\n## Before Committing\nRun `EXPLAIN (ANALYZE, BUFFERS)` against realistic data volume and confirm index usage, bounded rows read, and predictable buffer hits.\n",
    },
    RawStarterSpec {
        slug: "migration-review",
        title: "Database Migration Review",
        description: "Audit SQL migrations for table locks, rewrites, long transactions, backfill hazards, and expand-and-contract compatibility.",
        tags: &["codex", "database", "migrations", "reliability", "starter"],
        markdown_body: "---\nname: migration-review\ncategory: database\nharness: codex\nversion: \"1.0\"\n---\n# Database Migration Review\n\n## Why It Matters\nMigrations run against the live primary before new application code finishes deploying. Strong locks or incompatible column changes stall traffic and break running versions.\n\n## Statement Checklist\n1. **Locks & Rewrites**: Watch for `ALTER TABLE` operations that take `ACCESS EXCLUSIVE` locks or rewrite large tables (type changes, `NOT NULL` without a pre-validated check constraint, non-concurrent index builds).\n2. **Safe Index Creation**: Build indexes concurrently outside multi-statement transactions when supported.\n3. **Expand-and-Contract Compatibility**:\n   - Step 1: Add nullable columns/tables and deploy dual-writing or fallback reads.\n   - Step 2: Backfill in bounded, resumable batches outside hot transactions.\n   - Step 3: Add `NOT VALID` constraints, validate separately, then remove old columns in a later deploy.\n4. **Never Edit Applied Migrations**: Always add a new forward migration instead of mutating historical SQL files.\n",
    },
    RawStarterSpec {
        slug: "instrumentation",
        title: "Observability & Instrumentation",
        description: "Add connected OpenTelemetry traces, timed phase spans, safe structured attributes, and error recording to new flows and hot paths.",
        tags: &["codex", "observability", "tracing", "telemetry", "starter"],
        markdown_body: "---\nname: instrumentation\ncategory: observability\nharness: codex\nversion: \"1.0\"\n---\n# Observability & Instrumentation\n\n## Goal\nShip every new user-facing flow, cross-service call, background job, and latency-sensitive path with one connected trace from start to finish.\n\n## Checklist\n1. **Propagate Trace Context**: Carry parent trace/span headers across HTTP, RPC, queue, and worker boundaries so spans do not orphan.\n2. **Time Key Phases**: Add focused spans around DB calls, external APIs, serialization, cache misses, and retries — not noisy per-line spans.\n3. **Attach Safe Low-Cardinality Attributes**: Record entity IDs, operation names, outcome status, and row counts. **Never** attach secrets, raw tokens, request bodies, or customer PII.\n4. **Record Errors Explicitly**: Mark span error status and structured error kind/code rather than swallowing exceptions silently.\n5. **Verify Live Emission**: Confirm spans appear connected, correctly named, and non-duplicated in local or staging traces.\n",
    },
    RawStarterSpec {
        slug: "postmortem",
        title: "Bug Prior-Art & Postmortem",
        description: "Search prior art before fixing a bug and record concise root-cause, detection, fix, and prevention postmortems with every fix.",
        tags: &["codex", "reliability", "postmortem", "debugging", "starter"],
        markdown_body: "---\nname: postmortem\ncategory: reliability\nharness: codex\nversion: \"1.0\"\n---\n# Bug Prior-Art & Postmortem\n\n## Before Fixing: Prior Art\nSearch git history, existing postmortems, tests, and adjacent modules for matching symptoms, error strings, or previously attempted fixes. Cite relevant prior incidents so the same regression is not fixed twice in isolation.\n\n## Postmortem Template\n1. **Summary**: What broke, who/what was impacted, and severity.\n2. **Root Cause**: The exact faulty assumption or mechanism — cite file/symbol/invariant, not vague symptoms.\n3. **Prior Art**: Related past fixes or why earlier guards missed this path.\n4. **Resolution**: The minimal change that eliminated the root cause and how it was verified.\n5. **Prevention**: Regression test, assertion, lint rule, or architectural guard that stops recurrence.\n\n## Privacy Rule\nDescribe only code and general system behavior — never include customer names, emails, secrets, or private support links.\n",
    },
    RawStarterSpec {
        slug: "writing-typescript-unit-tests",
        title: "TypeScript Unit Tests",
        description: "Write high-signal TypeScript unit tests by extracting pure seams, using dependency injection instead of module mocking, and avoiding brittle assertions.",
        tags: &["codex", "testing", "typescript", "quality", "starter"],
        markdown_body: "---\nname: writing-typescript-unit-tests\ncategory: testing\nharness: codex\nversion: \"1.0\"\n---\n# TypeScript Unit Tests\n\n## Usefulness Gate\nWrite a unit test only when it protects non-trivial logic, invariants, parsers, state transitions, or real bug regressions. Skip unit tests for trivial copy/style tweaks or thin framework wrappers — use browser/integration tests for full DOM wiring instead.\n\n## High-ROI Patterns\n1. **Extract Pure Seams**: Move filtering, sorting, formatting, validation, and state reducers into pure `.ts` modules so tests run in milliseconds with zero DOM or network mocks.\n2. **Dependency Injection Over Module Mocking**: Pass ports, clocks, fetchers, or broadcast hubs explicitly as parameters instead of heavy module mocking.\n3. **Assert Contracts & Edge Cases**: Cover empty inputs, boundary indices, unicode/escaping, error rollbacks, and state invariants — never snapshot giant markup blobs.\n4. **Keep Tests Readable**: One clear behavior per test, inline minimal fixtures, and deterministic inputs (no wall-clock sleeps or flaky timers).\n",
    },
];

/// When to use each built-in system skill (`system_skills`), keyed by slug.
const SYSTEM_SKILL_DESCRIPTIONS: &[(&str, &str)] = &[
    (
        "catch-me-up",
        "Catch the user up on what changed across their mail, messages, tasks, and documents since they last looked.",
    ),
    (
        "what-i-did-yesterday",
        "Summarize what the user did yesterday from their activity, for a standup or a daily note.",
    ),
    (
        "configure-agent",
        "Create or change a custom agent: its instructions, tools, apps, and model.",
    ),
    (
        "compose-routines",
        "Draft or edit a routine: a scheduled or event-triggered automation with agent and code steps.",
    ),
];

/// Return every built-in first-party skill: the starter catalog and the
/// `system_skills` the product ships, with deterministic UUIDs and verified
/// SHA-256 digests. A system skill keeps its well-known `system_skills` id.
pub fn builtin_starter_skills() -> Vec<StarterSkillSeed> {
    let seeded_at = Utc
        .with_ymd_and_hms(2026, 12, 20, 0, 0, 0)
        .single()
        .expect("valid starter seed timestamp");

    let starters = RAW_STARTER_SKILLS.iter().map(|spec| {
        let skill_id = Uuid::new_v5(
            &STARTER_SKILL_NAMESPACE,
            format!("rox-starter-skill:{}", spec.slug).as_bytes(),
        );
        seed(
            skill_id,
            spec.slug,
            spec.title,
            spec.description,
            spec.tags.iter().map(|tag| (*tag).to_string()).collect(),
            spec.markdown_body.to_string(),
            seeded_at,
        )
    });
    let system = system_skills::SYSTEM_SKILLS.iter().map(|skill| {
        let description = SYSTEM_SKILL_DESCRIPTIONS
            .iter()
            .find(|(slug, _)| *slug == skill.slug)
            .map_or(skill.name, |(_, description)| description);
        seed(
            skill.id(),
            skill.slug,
            skill.name,
            description,
            vec!["system".to_string()],
            skill.render_content(),
            seeded_at,
        )
    });
    starters.chain(system).collect()
}

fn seed(
    skill_id: Uuid,
    slug: &str,
    title: &str,
    description: &str,
    tags: Vec<String>,
    markdown_body: String,
    seeded_at: DateTime<Utc>,
) -> StarterSkillSeed {
    let content_sha256 = compute_markdown_sha256(&markdown_body);
    // A changed body is a new revision, so its id derives from the digest.
    let revision_id = Uuid::new_v5(
        &STARTER_SKILL_NAMESPACE,
        format!("rox-starter-skill-rev:{slug}:{content_sha256}").as_bytes(),
    );
    StarterSkillSeed {
        skill_id,
        revision_id,
        slug: slug.to_string(),
        title: title.to_string(),
        description: description.to_string(),
        tags,
        frontmatter_json: extract_frontmatter_json(&markdown_body),
        markdown_body,
        content_sha256,
        seeded_at,
    }
}
