//! Measures delegated work against the fan-out cap while the number of
//! registered agent teammates grows, with stand-in turns that call no model.
//! How to run it and what the numbers mean:
//! `docs/development/agent-capacity.md`.

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

use agent_harness_core::fanout::MAX_LIVE_FANOUT;
use futures::stream::{FuturesUnordered, StreamExt};
use tokio::task::JoinSet;

use super::*;

/// How long a stand-in turn takes.
const TURN: Duration = Duration::from_secs(1);
/// How often the agent harness service wakes waiting sessions.
const SWEEP: Duration = Duration::from_secs(5);

/// Hands one teammate `delegated` sessions at once and runs them all. Returns
/// the most that held a slot at once and how long each waited for its own.
async fn delegate(
    pool: &PgPool,
    teammate: &RoxUserIdStr<'static>,
    delegated: usize,
) -> (usize, Vec<Duration>) {
    let slots = PgFanoutSlots::new(pool.clone(), MAX_LIVE_FANOUT);
    let mut due = Vec::new();
    for _ in 0..delegated {
        due.push(session(pool).await);
    }
    let mut started = HashSet::new();
    let mut waited = Vec::new();
    let mut most = 0;
    let mut turns = JoinSet::new();
    let asked = Instant::now();
    let mut sweep = tokio::time::interval(SWEEP);
    loop {
        for id in due.drain(..) {
            if slots.claim(teammate, id).await.unwrap() == SlotClaim::Running {
                assert!(started.insert(id), "a session started twice");
                waited.push(asked.elapsed());
                turns.spawn(async move {
                    tokio::time::sleep(TURN).await;
                    id
                });
            }
        }
        most = most.max(turns.len());
        if started.len() == delegated && turns.is_empty() {
            return (most, waited);
        }
        tokio::select! {
            Some(finished) = turns.join_next() => slots.release(finished.unwrap()).await.unwrap(),
            _ = sweep.tick() => due = slots.wakeable(teammate).await.unwrap(),
        }
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
#[ignore = "a measurement of about 40 seconds; see docs/development/agent-capacity.md"]
async fn delegated_work_against_the_number_of_registered_teammates(pool: PgPool) {
    let mut registered = Vec::new();
    for (register, delegated) in [(10, 3), (100, 6), (1000, 12), (1000, 3)] {
        while registered.len() < register {
            let name = format!("agent-{}", registered.len());
            registered.push(teammate_account(&pool, &name).await);
        }
        let (most, mut waited) = delegate(&pool, &registered[0], delegated).await;
        waited.sort();
        assert_eq!(most, usize::from(MAX_LIVE_FANOUT.get()).min(delegated));

        let held = sqlx::query_scalar!(
            r#"
            SELECT COUNT(*) AS "held!" FROM agent_session_fanout_slot
            WHERE claimed_at IS NOT NULL OR waiting_since IS NOT NULL
            "#
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(held, 0, "a finished session still holds a slot");

        println!(
            "delegated work: registered={register} delegated={delegated} active_limit={} \
             most_active={most} queue_latency_median={:?} queue_latency_max={:?}",
            MAX_LIVE_FANOUT.get(),
            waited[waited.len() / 2],
            waited[waited.len() - 1],
        );
    }
}

/// Nearest-rank percentile, with no fabricated percentile for an empty sample.
fn percentile(sorted: &[Duration], percent: usize) -> Option<Duration> {
    assert!((1..=100).contains(&percent));
    let rank = sorted.len().checked_mul(percent)?.div_ceil(100);
    sorted.get(rank.checked_sub(1)?).copied()
}

/// Optional scenario dimensions are deliberately small and bounded.
fn bounded_count(
    value: Option<&str>,
    default: usize,
    max: usize,
) -> std::result::Result<usize, &'static str> {
    let count = match value {
        Some(value) => value.parse().map_err(|_| "expected a positive integer")?,
        None => default,
    };
    if (1..=max).contains(&count) {
        Ok(count)
    } else {
        Err("count outside the capacity measurement bounds")
    }
}

#[test]
fn capacity_percentiles_use_nearest_rank_and_handle_an_empty_sample() {
    assert_eq!(percentile(&[], 95), None);
    let sample: Vec<_> = (1..=20).map(Duration::from_millis).collect();
    assert_eq!(percentile(&sample, 50), Some(Duration::from_millis(10)));
    assert_eq!(percentile(&sample, 95), Some(Duration::from_millis(19)));
    assert_eq!(percentile(&sample, 100), Some(Duration::from_millis(20)));
    assert_eq!(percentile(&sample[..1], 95), Some(Duration::from_millis(1)));
}

#[test]
fn capacity_dimensions_reject_zero_and_excess_load() {
    assert_eq!(bounded_count(None, 4, 16), Ok(4));
    assert_eq!(bounded_count(Some("16"), 4, 16), Ok(16));
    for invalid in ["", "0", "17", "-2", "1.5", "9999999999999999999999999"] {
        assert!(bounded_count(Some(invalid), 4, 16).is_err());
    }
}

fn scenario_count(name: &str, default: usize, max: usize) -> usize {
    let value = match std::env::var(name) {
        Ok(value) => Some(value),
        Err(std::env::VarError::NotPresent) => None,
        Err(std::env::VarError::NotUnicode(_)) => panic!("{name} must be Unicode"),
    };
    bounded_count(value.as_deref(), default, max)
        .unwrap_or_else(|error| panic!("{name}: {error} (maximum {max})"))
}

/// Exercise real PgFanoutSlots claims across distinct adapters/pools sharing
/// the scratch database. Each session belongs to exactly one adapter, while
/// a teammate's sweep observes slots held by all of them.
async fn delegate_across_adapters(
    adapters: &[PgFanoutSlots],
    teammate: &RoxUserIdStr<'static>,
    sessions: Vec<AgentSessionId>,
    requested: Instant,
    active: &AtomicUsize,
    peak: &AtomicUsize,
) -> (usize, Vec<Duration>) {
    let owners: HashMap<_, _> = sessions
        .iter()
        .enumerate()
        .map(|(index, id)| (*id, index % adapters.len()))
        .collect();
    let delegated = sessions.len();
    let mut due = sessions;
    let mut started = HashSet::new();
    let mut waited = Vec::new();
    let mut most = 0;
    let mut turns = JoinSet::new();
    let mut sweep = tokio::time::interval(SWEEP);
    sweep.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    let mut sweep_adapter = 0;
    loop {
        // Unlike the original single-teammate measurement, these requests
        // contend for the real advisory lock via independent connection pools.
        let claims: FuturesUnordered<_> = due
            .drain(..)
            .map(|id| {
                let adapter = &adapters[owners[&id]];
                async move {
                    (
                        id,
                        adapter.claim(teammate, id).await.unwrap(),
                        requested.elapsed(),
                    )
                }
            })
            .collect();
        let mut claims = claims;
        while let Some((id, claim, latency)) = claims.next().await {
            if claim == SlotClaim::Running {
                assert!(started.insert(id), "a session started twice");
                waited.push(latency);
                let held = active.fetch_add(1, Ordering::SeqCst) + 1;
                peak.fetch_max(held, Ordering::SeqCst);
                turns.spawn(async move {
                    tokio::time::sleep(TURN).await;
                    id
                });
                most = most.max(turns.len());
                assert!(most <= usize::from(MAX_LIVE_FANOUT.get()));
            }
        }
        if started.len() == delegated && turns.is_empty() {
            return (most, waited);
        }
        tokio::select! {
            Some(finished) = turns.join_next() => {
                let id = finished.unwrap();
                adapters[owners[&id]].release(id).await.unwrap();
                active.fetch_sub(1, Ordering::SeqCst);
            },
            _ = sweep.tick() => {
                due = adapters[sweep_adapter].wakeable(teammate).await.unwrap();
                sweep_adapter = (sweep_adapter + 1) % adapters.len();
            },
        }
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
#[ignore = "bounded multi-teammate measurement; see docs/development/agent-capacity.md"]
async fn multi_teammate_fanout_capacity(pool: PgPool) {
    let teammates = scenario_count("ROX_CAPACITY_TEAMMATES", 4, 16);
    let delegated = scenario_count("ROX_CAPACITY_SESSIONS", 6, 12);
    let replicas = scenario_count("ROX_CAPACITY_REPLICAS", 2, 4);
    let count = teammates * delegated;
    // Connect independent clients to the SAME sqlx-created scratch database.
    // These are in-process adapters, not real harness processes or sandboxes.
    const CONNECTIONS_PER_ADAPTER: u32 = 4;
    let mut pools = Vec::new();
    for _ in 0..replicas {
        pools.push(
            sqlx::postgres::PgPoolOptions::new()
                .max_connections(CONNECTIONS_PER_ADAPTER)
                .connect_with((*pool.connect_options()).clone())
                .await
                .unwrap(),
        );
    }
    let adapters: Vec<_> = pools
        .iter()
        .map(|pool| PgFanoutSlots::new(pool.clone(), MAX_LIVE_FANOUT))
        .collect();
    let mut workload = Vec::new();
    for index in 0..teammates {
        let teammate = teammate_account(&pool, &format!("multi-agent-{index}")).await;
        let mut sessions = Vec::new();
        for _ in 0..delegated {
            sessions.push(session(&pool).await);
        }
        workload.push((teammate, sessions));
    }
    let postgres_version: String = sqlx::query_scalar("SELECT current_setting('server_version')")
        .fetch_one(&pool)
        .await
        .unwrap();

    // Setup/migrations and fixture creation do not count towards throughput.
    let requested = Instant::now();
    let active = AtomicUsize::new(0);
    let peak = AtomicUsize::new(0);
    let measurements = tokio::time::timeout(
        Duration::from_secs(120),
        futures::future::join_all(workload.into_iter().map(|(teammate, sessions)| {
            let (adapters, active, peak) = (&adapters, &active, &peak);
            async move {
                delegate_across_adapters(adapters, &teammate, sessions, requested, active, peak)
                    .await
            }
        })),
    )
    .await
    .expect("bounded fan-out scenario did not finish in 120 seconds");
    let elapsed = requested.elapsed();
    let team_peaks: Vec<_> = measurements.iter().map(|(most, _)| *most).collect();
    let mut waits: Vec<_> = measurements
        .into_iter()
        .flat_map(|(_, waits)| waits)
        .collect();
    waits.sort_unstable();
    assert_eq!(
        waits.len(),
        count,
        "not all submitted sessions claimed a slot"
    );
    assert_eq!(active.load(Ordering::SeqCst), 0);
    let global_peak = peak.load(Ordering::SeqCst);
    assert!(global_peak <= teammates * usize::from(MAX_LIVE_FANOUT.get()));
    let held = sqlx::query_scalar!(
        r#"
        SELECT COUNT(*) AS "held!" FROM agent_session_fanout_slot
        WHERE claimed_at IS NOT NULL OR waiting_since IS NOT NULL
        "#
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(held, 0, "a finished session still holds a slot");

    let ms = |duration: Duration| duration.as_secs_f64() * 1_000.0;
    let percentile_ms = |percent| percentile(&waits, percent).map(ms);
    let throughput = f64::from(u32::try_from(count).unwrap()) / elapsed.as_secs_f64();
    let result = serde_json::json!({
        "schema_version": 1,
        "workload": "pg_fanout_sleeping_stand_ins",
        "revision": std::env::var("ROX_CAPACITY_REVISION").ok(),
        "environment": {
            "os": std::env::consts::OS,
            "arch": std::env::consts::ARCH,
            "available_parallelism": std::thread::available_parallelism().ok().map(|n| n.get()),
            "postgres_version": postgres_version,
            "debug_assertions": cfg!(debug_assertions),
            "connections_per_adapter": CONNECTIONS_PER_ADAPTER,
        },
        "teammates": teammates,
        "sessions_per_teammate": delegated,
        "independent_pg_adapters": replicas,
        "active_limit_per_teammate": MAX_LIVE_FANOUT.get(),
        "stand_in_turn_ms": ms(TURN),
        "sweep_ms": ms(SWEEP),
        "completed": count,
        "peak_held_slots": global_peak,
        "peak_held_slots_by_teammate": team_peaks,
        "leftover_slots": held,
        "elapsed_ms": ms(elapsed),
        "throughput_sessions_per_s": throughput,
        "queue_latency_ms": {
            "p50": percentile_ms(50),
            "p95": percentile_ms(95),
            "max": percentile_ms(100),
        },
        "unmeasured": ["real_model_latency", "model_cost", "sandbox", "process_cpu_rss",
            "production_hardware", "distinct_harness_processes"],
    });
    println!("ROX_CAPACITY_RESULT {result}");

    drop(adapters);
    for pool in pools {
        pool.close().await;
    }
}
