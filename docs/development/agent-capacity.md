# Agent capacity: registered agents, active runs, delegated work

How many agents exist and how many can work at once are separate numbers. This
page lists the limits in the code, how to measure what they do, and one recorded
measurement. **The number of registered agents is not a concurrent capacity
target:** no figure here says how many agents can work at the same time across
the product.

## Agreed limits

The owner accepted the limits already in the code on 2026-12-25.

| What | Limit | Where |
| --- | --- | --- |
| Registered personal bots | 6 per person | `MAX_PERSONAL_BOTS`, `crates/ai/cloud_agents/bots/core/src/models.rs` |
| Active event-triggered routine runs | 2 per harness instance | `EVENT_CONCURRENCY`, `services/agent_harness_service/src/scheduling.rs` |
| Delegated sessions running a turn | 3 per agent teammate | `MAX_LIVE_FANOUT`, `crates/ai/sessions/agent_harness/core/src/fanout.rs` |
| Background spend of a person's bots | $50 a day, $5 a run by default | `crates/billing/ai_admission/src/bot_limit.rs` |

These have no limit on how many are active at once:

- Routine runs started by a schedule. The dispatcher takes up to 10 due routines
  per poll and starts each without waiting for earlier ones to finish
  (`pg_polling_dispatcher.rs`). Only the daily spend limit holds a bot's.
- Sessions in a chain that a person or a routine started (`fanout.rs`).

There is also no limit on registered agents across the product.

## Measure

The measurements are ignored tests. They use scratch databases that
`#[sqlx::test]` creates and drops, and stand-in runs that sleep. They call no
model, start no sandbox, and cost nothing. With a local `DATABASE_URL`:

```sh
cargo test -p scheduled_action_inbound -p scheduled_action_outbound \
  -p agent_harness_outbound --lib -- --ignored --nocapture capacity
```

Each also fails when more runs are active than its limit allows, or when a slot
or a task is left behind.

## Recorded measurement

2026-12-24, revision `76ba2ff44cb3c5ade6ce0a90b8baa45fe8621478`, one run,
unoptimized build, 4 cores, Postgres 16.16 on the same machine.

**Delegated work.** One teammate is handed sessions at once, each turn takes 1 s,
and waiting sessions are woken every 5 s as in the service.

| Registered teammates | Delegated | Most active | Queue latency, median | Queue latency, max |
| --- | --- | --- | --- | --- |
| 10 | 3 | 3 | 9 ms | 11 ms |
| 100 | 6 | 3 | 5.02 s | 5.02 s |
| 1000 | 12 | 3 | 10.02 s | 15.02 s |
| 1000 | 3 | 3 | 6 ms | 7 ms |

Latency follows the length of the line. With 3 sessions it was the same at 10
and at 1000 registered teammates.

**Event-triggered runs.** 8 runs are due at once and each takes 200 ms.

| Active limit | Most active | Queue latency, median | Queue latency, max |
| --- | --- | --- | --- |
| 1 | 1 | 4.01 s | 7.01 s |
| 2 (the service's) | 2 | 2.00 s | 3.00 s |
| 4 | 4 | 1.00 s | 1.00 s |

**Time to stop.**

| Active runs | A stop reaches all of them, median | Max of 50 |
| --- | --- | --- |
| 1 | 0.8 ms | 29.7 ms |
| 2 | 1.4 ms | 5.9 ms |
| 4 | 2.6 ms | 3.8 ms |

On shutdown the event worker drained 1, 2 and 4 active runs in under 0.1 ms and
started none of those still queued. Stand-in runs end as soon as they are told
to, so this is the worker's own share only.

**What the numbers show.** Both queues hand out free places on a timer, every
1 s for event runs and every 5 s for delegated sessions. A run shorter than the
timer leaves its place empty until the next tick, so for short work the timer,
and not the limit, sets the latency.

## Isolation, spend, and leftovers

Checked by regular tests, not by the measurement:

- Memory: `cargo test -p memory_outbound`, which includes
  `an_agent_reads_only_its_own_memory_whatever_agent_it_names` and
  `entries_belong_to_one_agent_and_its_owner`.
- Spend: `bot_limits` in `scheduled_action_core`, which includes
  `runs_that_start_together_stay_within_the_limit`. It uses made-up costs.
- Leftovers: the measurements assert that no fan-out slot stays held and no run
  stays tracked.

## Not measured

- Real model calls, sandboxes and hosted computers, so neither a real turn's
  time to stop nor its cost.
- Several harness instances, or many teammates with work waiting at once.
- Memory isolation while runs are active.
- Production hardware and the production Postgres version.

## Concurrent PostgreSQL fan-out measurement

The original run grew the count of **registered** teammates but queued work
for only one. The additional ignored `multi_teammate_fanout_capacity` test
queues work for multiple teammates at once and uses distinct PostgreSQL
connection pools/adapters pointed at the same SQLx-created scratch database.
Claims for each teammate can contend across the adapters; each session is
owned by one adapter and the sweep sees their shared queue. The original
measurement remains available for comparison.

Only run this on a disposable development PostgreSQL instance; never point
`DATABASE_URL` at a hosted or production database. Use the same hardware,
PostgreSQL version, Rust build profile, pool size and workload for baseline
and candidate:

```sh
ROX_CAPACITY_REVISION="$(git rev-parse HEAD)" \
  ROX_CAPACITY_TEAMMATES=4 ROX_CAPACITY_SESSIONS=6 ROX_CAPACITY_REPLICAS=2 \
  just rust-test --release -p agent_harness_outbound --lib \
  multi_teammate_fanout_capacity -- --ignored --nocapture
```

All three dimensions are optional (defaults above), bounded respectively to
1–16 teammates, 1–12 delegated sessions per teammate and 1–4 adapter pools
with four connections each. There is a 120-second deadline for dispatching
and draining the measured workload. There is no model request, sandbox,
network service other than scratch PostgreSQL, or paid API usage.

The test prints one `ROX_CAPACITY_RESULT` line followed by JSON
(`schema_version: 1`). Record the JSON for the baseline and candidate at
matching scenario settings, preferably at least five runs each. Compare
median run throughput and median of each run's p95 queue-to-claim latency
alongside p50/max and aggregate/per-teammate peak held slots. Fixture creation
and migrations are excluded from the wall-clock measurement; queue-to-claim
latency includes waiting for the sweep and database claims. The benchmark fails
on duplicate starts, incomplete work, cap violations, timeout or leftover slots.
Do not declare a regression from a single noisy run or use these advisory
measurements to skip required CI. No performance threshold has been calibrated.

Reported environment metadata includes architecture, OS, available logical
parallelism, PostgreSQL version, debug assertions and pool size; process CPU and
RSS are not measured. Record them separately with suitable local profiling on
the same release build, excluding Cargo compilation. This is still a sleep
stand-in that measures the real PostgreSQL adapter path, **not** distinct
harness processes, model or sandbox latency, real token costs, or production
capacity. Those require representative traces or a separate authorized
isolated workload; do not infer them from these numbers.


## Restricted-resource SQL-path evidence

When building the full Rust harness is not possible, the
[isolated SQL-path pilot](../../tooling/agent_capacity/README.md) runs the
actual adapter statements and fan-out table migration against a minimal,
synthetic, private Unix-socket-only PostgreSQL cluster. It reports measured
query/queue latency, throughput, bounded process CPU/RSS evidence and separate
sanitized operation/resource rankings. See its recorded six-run baseline;
it does **not** substitute for the full Rust benchmark, real model/sandbox
traffic, or production performance measurements.
