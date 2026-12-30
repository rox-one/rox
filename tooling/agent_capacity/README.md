# Agent resource evidence

Use this when the full Rust fan-out capacity test is too expensive to build, or
when reviewing a constrained experiment before running a service-level
benchmark. The preferred harness is still
[`multi_teammate_fanout_capacity`](../../docs/development/agent-capacity.md#concurrent-postgresql-fan-out-measurement):
it runs the real Rust adapter with the full SQLx migration setup. This pilot
runs the **exact extracted PostgreSQL queries**, not the compiled Rust adapter.

## Isolated SQL-path experiment

Requirements: Linux/macOS, Python 3, installed PostgreSQL (initdb, pg_ctl, pg_config and
libpq), ps, an unprivileged user, free disk space for a small scratch cluster,
and trusted source files. No third-party Python packages. From a clean checkout:

```sh
python3 tooling/agent_capacity/measure_fanout_sql.py \
  --repo . --revision "$(git rev-parse HEAD)" > /tmp/fanout-evidence.json
```

The runner reads the adapter's claim lock, count, running/waiting insert,
release and wakeable SQL statements directly from the source and uses the
actual fan-out table migration, with minimal **synthetic** referenced tables.
It checks query shapes and the cap/grace constant so a changed adapter fails
rather than silently benchmarking old SQL. It records SHA-256 of all three
source inputs; a git checkout must match the requested revision and have clean
copies of those inputs, while an exported snapshot is marked as supplied.
Do not run SQL extracted from unreviewed sources.

Each run creates an owned temporary cluster with a private Unix socket, no TCP
listener, a separate non-superuser database role, and no existing database
access. It does not consult the user's database URL or PG environment. Actual
concurrent libpq queries are sent through separate adapter connection pools;
turns are sleeping stand-ins and the Python scheduler is an approximation of
the existing sweep. The default 4 teammates × 6 sessions × 2 adapters × 4
connections exercises a cap of 3 per teammate with one-second stand-ins and
the existing five-second sweep. Dimensions are bounded to 1–8 teammates,
1–12 sessions, 1–4 adapter pools, 20–1000 ms turns and 50–5000 ms sweeps.
The workload deadline is 120 seconds and query timeout 5 seconds. The run
fails on duplicate start, cap overshoot, incomplete workload or nonzero
leftover held/waiting slots. Output occurs only after the privately owned
cluster was stopped, its status checked, and its temporary directory removed.
A shorter sweep is a **fixture parameter**, not a change to the running app.

Report fields:

- Throughput, wall time, completed slots, aggregate/per-teammate peak and
  cleanup. Queue-to-claim latency includes scheduler wait and claim time;
  the advisory lock roundtrip includes client/socket/SQL overhead, not a pure
  PostgreSQL wait-event measurement.
- Individual SQL roundtrips and inclusive claim transaction/pool wait.
  Do not sum parent and child timings into an exclusive CPU figure.
- Client-process CPU during measurement (including sampler overhead) and
  lifetime RSS high-water mark, eight private PostgreSQL backends' CPU
  deltas from `ps` (coarse clock), maximum observed **individual** backend
  RSS, sample counts at ~100 ms. RSS can include shared pages; never add
  individual RSS and call it database density. This excludes fixture setup
  from throughput and backend CPU deltas, and excludes the PostgreSQL
  server's other process roles. Missing backend measurements are null.
- No per-operation CPU or memory, real model/LLM cost, real sent data,
  sandbox start, full Rust harness, production hardware or capacity
  observations are claimed.

## Sanitized evidence ranking

`rank.py` ranks **numeric samples** by separate dimensions; it does not read
raw spans, logs, database contents, messages, external destinations, or tokens.
Prepare an independent reviewed JSON allowlist of static operation IDs from
the relevant known source/graph identifiers. The benchmark uses its own
curated names under `agent_harness_outbound.fanout_slots.*` for known functions
and stages; they are labels, not a new graph registry. For those labels:

```sh
PYTHONPATH=tooling/agent_capacity python3 -c \
  'import json; from measure_fanout_sql import OPS; print(json.dumps(OPS))' \
  > /tmp/allowed-operations.json
python3 -c 'import json; x=json.load(open("/tmp/fanout-evidence.json")); print(json.dumps(x["evidence"]))' \
  > /tmp/evidence-samples.json
python3 tooling/agent_capacity/rank.py /tmp/evidence-samples.json \
  --allowlist /tmp/allowed-operations.json --top 15
```

The version-1 sample envelope has `schema_version`, 40-hex source
`revision`, `kind` (synthetic PostgreSQL fixture, isolated local workload,
or sanitized profile export), and a bounded `samples` array. Each sample
has a unique numeric `sample_id`, a reviewed `operation_id`, `metrics` and
optional `effects`. Metrics are explicit nonnegative integers or null:

| Field | Unit and meaning |
| --- | --- |
| `wall_ns` | Per-operation wall duration, inclusive unless the source proves otherwise |
| `cpu_ns` | Measured operation CPU time, not inferred from wall duration |
| `db_queue_ns` | Explicit measured scheduling/database wait (document its boundary) |
| `db_lock_roundtrip_ns` | Measured client lock-query roundtrip, not pure lock wait |
| `peak_rss_bytes` | Observed high-water RSS for the measured operation or defined window |
| `llm_public_usage_picodollars` | Exact public-provider usage from the existing trusted billing evidence, not customer money |
| `external_calls` | Explicit observed count of external calls |

Observed `effects` counts may be recorded for `paid_llm`, `sends_data`,
`deletes`, and `schema_change` only when there is runtime evidence. A static
code graph rule match is not a measurement; leave absent observations unknown
and never price raw tokens by guessing. Null/missing observations are excluded,
not replaced with zero. Each row reports observed/missing counts,
p50/p95/max, cumulative duration/cost/count or **peak** RSS. Rankings are
independent per dimension, not a composite score; partial coverage is visible.
Do not compare counts across overlapping spans or concatenate repeated runs
without creating unique record IDs and matching measurement boundaries.

The sanitizer rejects unknown fields, unreviewed operation IDs, duplicate
sample IDs/JSON fields, malformed values and oversized input. It never echoes
rejected data, and this offline tool has no network access code. Never use
customer identifiers, prompt content, arbitrary URLs or trace/span IDs as
operation labels. Do not copy raw observability exports into the repository.
The allowlist must be prepared from trusted source rather than derived from
untrusted input; this is not a replacement for the existing telemetry
collection or billing authority.

The current pilot only populates wall, fan-out queue-to-claim and lock
roundtrip samples. A source-level top 15 for CPU/RSS, actual LLM expenditure
and exterior effects remains **unknown** until separately measured and
sanitized. Existing runtime telemetry and billing evidence can feed this
format in an authorized isolated run; no new live traffic is initiated.

Tests (no model, sandbox, remote service, or database required):

```sh
python3 tooling/agent_capacity/test_resource_rank.py
```

## Recorded narrow baseline

2026-12-28, source revision `46221daa893fce33a40a0bafc4b71539b108972a`
(exported exact GitHub source inputs; see hashes in
[`recorded-baseline.json`](recorded-baseline.json)), Darwin arm64, 10 logical
CPUs, PostgreSQL 16.13 (Homebrew), 4 teammates, 6 sessions each, 2 adapters ×
4 connections, one-second stand-ins. Three fresh clusters per sweep setting,
same measurement code and fixtures. All six runs completed 24 sessions with
aggregate peak 12 (3 per teammate), zero slots left, and verified private
cluster shutdown/removal. All backend snapshots returned data; CPU clock
granularity remains coarse (an observed 0 ms delta is not proof of no CPU use).

| Sweep | Run | Wall s | Sessions/s | Queue p95 ms | Claim p95 ms | Lock RTT p95 ms | Backend CPU ms | Max individual backend RSS MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 5000 ms | 1 | 6.0205 | 3.9864 | 5015.547 | 5.068 | 3.923 | 40 | 13.500 |
| 5000 ms | 2 | 6.0224 | 3.9851 | 5013.029 | 5.351 | 4.236 | 30 | 13.500 |
| 5000 ms | 3 | 6.0301 | 3.9800 | 5014.925 | 4.833 | 3.908 | 50 | 13.609 |
| 1000 ms | 1 | 3.0319 | 7.9159 | 2023.623 | 7.235 | 5.002 | 80 | 13.594 |
| 1000 ms | 2 | 2.0308 | 11.8181 | 1029.528 | 8.208 | 4.210 | 0 | 13.594 |
| 1000 ms | 3 | 3.0344 | 7.9093 | 2017.848 | 5.241 | 4.204 | 50 | 13.516 |

Medians of the three run-level values: **3.985 sessions/s** and
**5014.9 ms queue p95** at 5 s; **7.916 sessions/s** and **2017.8 ms queue
p95** at 1 s. The two 1 s trials needed two sweep ticks because release and
sweep can race. Inclusive claim p95 stayed in single-digit milliseconds.
This suggests polling, not the measured SQL claim roundtrip, dominates this
particular stand-in. The 1.99× throughput ratio here is a **fixture
sensitivity measurement**, not a change to production timers or a service
capacity/optimization claim. With only three runs per setting and coarse
CPU samples it is not a calibrated regression threshold; compare at least
five matching runs on an isolated host before a threshold or infrastructure
change. The full Rust/SQLx benchmark and real model/sandbox workload remain
unmeasured here.

For the next stage, run the existing ignored Rust measurement on a verified
disposable Linux/PostgreSQL test environment; compare a representative
authorized isolated service scenario using existing runtime/GenAI telemetry
and trusted billing ledger. Use measured exclusive CPU/profile attribution,
not static dependency graph paths, to rank the actual resource-heavy
functions; attach operation/effect evidence without revealing prompts,
credentials or identity.
