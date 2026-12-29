#!/usr/bin/env python3
"""Measure the fan-out adapter's exact SQL on a private scratch PostgreSQL."""

import argparse
import concurrent.futures
import contextlib
import ctypes
import ctypes.util
import hashlib
import json
import os
import platform
import queue
import re
import resource
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from collections import Counter
from decimal import Decimal
from pathlib import Path

from rank import REVISION, rank

ADAPTER = "crates/ai/sessions/agent_harness/outbound/src/fanout_slots.rs"
CORE = "crates/ai/sessions/agent_harness/core/src/fanout.rs"
MIGRATION = "crates/rox_db/rox_db_client/migrations/20261202170619_agent_session_fanout_slot.sql"
PREFIX = "agent_harness_outbound.fanout_slots."
OPS = tuple(PREFIX + name for name in (
    "claim", "claim.lock", "claim.counts", "claim.insert_running",
    "claim.insert_waiting", "release", "wakeable", "queue_to_claim",
))
QUERY = re.compile(r'sqlx::query(?:_scalar)?!\(\s*(?:r#"(?P<raw>.*?)"#|"(?P<literal>[^"]*)")', re.S)


def queries(source, start, end):
    section = source.split(f"async fn {start}(", 1)[1].split(f"async fn {end}(", 1)[0]
    return [match["raw"] or match["literal"] for match in QUERY.finditer(section)]


def load_adapter(repo):
    files = {path: (repo / path).read_bytes() for path in (ADAPTER, CORE, MIGRATION)}
    code = files[ADAPTER].decode()
    core = files[CORE].decode()
    lock, counts, running, waiting = queries(code, "claim", "release")
    (release,) = queries(code, "release", "give_back")
    (wakeable,) = queries(code, "wakeable", "waiting_teammates")
    shape = (
        "pg_advisory_xact_lock" in lock and '"running!"' in counts and '"ahead!"' in counts
        and "INSERT INTO agent_session_fanout_slot" in running
        and "claimed_at = now()" in running
        and "INSERT INTO agent_session_fanout_slot" in waiting
        and "waiting_since = COALESCE" in waiting
        and "claimed_at = NULL, waiting_since = NULL" in release
        and "ORDER BY slot.waiting_since" in wakeable
        and re.search(r"counts\.running\.saturating_add\(counts\.ahead\)\s*<\s*max_live", code)
    )
    if not shape:
        raise ValueError("adapter semantics changed; review extraction before measuring")
    grace = re.search(r"const CLAIM_GRACE_SECONDS:\s*f64\s*=\s*(\d+(?:\.\d+)?);", code)
    cap = re.search(r"const MAX_LIVE_FANOUT: MaxLiveFanout\s*=\s*MaxLiveFanout::new\(NonZeroU16::new\((\d+)\)", core)
    if grace is None or cap is None or not 1 <= int(cap[1]) <= 16:
        raise ValueError("adapter configuration changed")
    sql = dict(zip(("lock", "counts", "insert_running", "insert_waiting", "release", "wakeable"),
                   (lock, counts, running, waiting, release, wakeable)))
    hashes = {path: hashlib.sha256(value).hexdigest() for path, value in files.items()}
    return sql, grace[1], int(cap[1]), files[MIGRATION].decode(), hashes


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def command(args, check=True, **kwargs):
    # Explicit executables/arguments only. Never inherit PG* settings (including
    # options or credentials) from the caller.
    env = {key: value for key, value in os.environ.items() if not key.startswith("PG")}
    return subprocess.run(args, env=env, check=check, capture_output=True, text=True, **kwargs)


class LibPQ:
    def __init__(self):
        # Prefer the same installed PostgreSQL distribution as pg_config.
        libdir = command(["pg_config", "--libdir"]).stdout.strip()
        filenames = ("libpq.dylib", "libpq.so", "libpq.so.5")
        lib = next((str(Path(libdir) / name) for name in filenames if (Path(libdir) / name).is_file()), None)
        self.lib = ctypes.CDLL(lib or ctypes.util.find_library("pq") or "libpq.so")
        ptr, integer, string = ctypes.c_void_p, ctypes.c_int, ctypes.c_char_p
        signatures = (
            ("PQconnectdb", ptr, [string]), ("PQstatus", integer, [ptr]),
            ("PQfinish", None, [ptr]), ("PQbackendPID", integer, [ptr]),
            ("PQexec", ptr, [ptr, string]),
            ("PQexecParams", ptr, [ptr, string, integer, ptr, ctypes.POINTER(string), ptr, ptr, integer]),
            ("PQresultStatus", integer, [ptr]), ("PQntuples", integer, [ptr]),
            ("PQnfields", integer, [ptr]), ("PQgetvalue", string, [ptr, integer, integer]),
            ("PQclear", None, [ptr]),
        )
        for name, result, args in signatures:
            function = getattr(self.lib, name)
            function.restype = result
            function.argtypes = args

    def connect(self, socket, database, user):
        # The directory was created by this process, without whitespace.
        return Connection(self.lib, f"host={socket} port=15762 dbname={database} user={user} connect_timeout=3")


class Connection:
    def __init__(self, pq, info):
        self.pq = pq
        self.conn = pq.PQconnectdb(info.encode())
        if not self.conn or pq.PQstatus(self.conn) != 0:
            self.close()
            raise RuntimeError("could not connect to private scratch database")
        self.pid = pq.PQbackendPID(self.conn)

    def close(self):
        if self.conn:
            self.pq.PQfinish(self.conn)
            self.conn = None

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def query(self, sql, *params):
        if params:
            values = (ctypes.c_char_p * len(params))(*(str(value).encode() for value in params))
            result = self.pq.PQexecParams(self.conn, sql.encode(), len(params), None, values, None, None, 0)
        else:
            result = self.pq.PQexec(self.conn, sql.encode())
        if not result:
            raise RuntimeError("scratch query failed")
        try:
            if self.pq.PQresultStatus(result) not in (1, 2):
                raise RuntimeError("scratch query failed")
            return [
                tuple(self.pq.PQgetvalue(result, row, col).decode()
                      for col in range(self.pq.PQnfields(result)))
                for row in range(self.pq.PQntuples(result))
            ]
        finally:
            self.pq.PQclear(result)


@contextlib.contextmanager
def scratch_cluster():
    # A unique socket directory and data directory: no TCP or existing
    # PostgreSQL instance; the caller's DATABASE_URL is never consulted.
    root = Path(tempfile.mkdtemp(prefix="rox-capacity-", dir="/tmp"))
    data = root / "data"
    initialized = False
    try:
        command(["initdb", "-D", str(data), "--username=bench_admin", "--auth=trust",
                 "--encoding=UTF8", "--no-locale"], timeout=30)
        initialized = True
        options = f"-c listen_addresses= -k {root} -p 15762 -c unix_socket_permissions=0700 -c max_connections=32"
        command(["pg_ctl", "-D", str(data), "-l", str(root / "server.log"), "-o", options,
                 "-w", "-t", "20", "start"], timeout=30)
        pq = LibPQ()
        with pq.connect(root, "postgres", "bench_admin") as admin:
            require(admin.query("SHOW listen_addresses") == [("",)], "TCP listener unexpectedly enabled")
            require(admin.query("SELECT inet_server_addr() IS NULL") == [("t",)], "scratch connection is not a Unix socket")
            admin.query("CREATE ROLE bench_runner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE")
            admin.query("CREATE DATABASE rox_bench OWNER bench_runner")
        yield pq, root
    finally:
        if initialized:
            # Even a start failure could have left a live process: stop only
            # this data directory. Never delete until status says not running.
            status = command(["pg_ctl", "-D", str(data), "status"], check=False)
            if status.returncode == 0:
                command(["pg_ctl", "-D", str(data), "-m", "fast", "-w", "-t", "20", "stop"], timeout=30)
            status = command(["pg_ctl", "-D", str(data), "status"], check=False)
            if status.returncode != 3:
                raise RuntimeError("private scratch PostgreSQL shutdown could not be verified; retained its data directory")
        shutil.rmtree(root)


def setup(conn, migration, teammates, sessions):
    require(conn.query("SELECT current_database(), current_user") == [("rox_bench", "bench_runner")], "wrong scratch identity")
    require(conn.query("SELECT rolsuper FROM pg_roles WHERE rolname=current_user") == [("f",)], "benchmark must not execute as a superuser")
    conn.query("SET statement_timeout='5s'")
    conn.query('CREATE TABLE "User" (id text PRIMARY KEY)')
    conn.query("CREATE TABLE agent_session (id uuid PRIMARY KEY, turn_state text NOT NULL DEFAULT 'idle', archived_by text)")
    conn.query("BEGIN")
    conn.query(migration)
    conn.query("COMMIT")
    workload = []
    for team in range(teammates):
        identity = f"synthetic-agent-{team}"
        conn.query('INSERT INTO "User" (id) VALUES ($1)', identity)
        for session in range(sessions):
            identifier = str(uuid.UUID(int=team * sessions + session + 1))
            conn.query("INSERT INTO agent_session (id) VALUES ($1)", identifier)
            workload.append((identity, identifier, session))
    return workload


class Recorder:
    def __init__(self):
        self.samples = []
        self.lock = threading.Lock()

    def add(self, operation, **metrics):
        with self.lock:
            self.samples.append({"sample_id": len(self.samples),
                                 "operation_id": PREFIX + operation, "metrics": metrics})

    def timed(self, name, job, lock_roundtrip=False):
        start = time.perf_counter_ns()
        value = job()
        elapsed = time.perf_counter_ns() - start
        metrics = {"wall_ns": elapsed}
        if lock_roundtrip:
            metrics["db_lock_roundtrip_ns"] = elapsed
        self.add(name, **metrics)
        return value


class AdapterPool:
    def __init__(self, connections):
        self.connections = queue.Queue()
        for connection in connections:
            self.connections.put(connection)

    @contextlib.contextmanager
    def borrow(self):
        conn = self.connections.get(timeout=10)
        try:
            yield conn
        finally:
            self.connections.put(conn)


def claim(pool, sql, grace, cap, recorder, team, session):
    start = time.perf_counter_ns()
    with pool.borrow() as conn:
        conn.query("BEGIN")
        try:
            recorder.timed("claim.lock", lambda: conn.query(sql["lock"], team), True)
            counts = recorder.timed("claim.counts", lambda: conn.query(sql["counts"], team, session, grace))
            running, ahead = map(int, counts[0])
            started = running + ahead < cap
            name = "insert_running" if started else "insert_waiting"
            recorder.timed("claim." + name, lambda: conn.query(sql[name], session, team))
            conn.query("COMMIT")
        except Exception:
            conn.query("ROLLBACK")
            raise
    recorder.add("claim", wall_ns=time.perf_counter_ns() - start)
    return started, time.perf_counter_ns()


def process_snapshot(pids):
    """CPU from ps cumulative time; RSS in KiB. No command lines or user data."""
    try:
        result = command(["ps", "-p", ",".join(map(str, pids)), "-o", "pid=,time=,rss="], check=False, timeout=2)
    except (OSError, subprocess.TimeoutExpired):
        return None
    if result.returncode:
        return None
    samples = {}
    try:
        for line in result.stdout.splitlines():
            pid, cpu, rss = line.split()
            seconds = Decimal(0)
            for part in cpu.split(":"):
                seconds = seconds * 60 + Decimal(part)
            samples[int(pid)] = (int(seconds * 1_000_000_000), int(rss) * 1024)
    except (ValueError, ArithmeticError):
        return None
    return samples if set(samples) == set(pids) else None


@contextlib.contextmanager
def resources(pids):
    before = resource.getrusage(resource.RUSAGE_SELF)
    db_before = process_snapshot(pids)
    peaks = []
    snapshots_failed = 0
    if db_before:
        peaks.append(max(rss for _, rss in db_before.values()))
    else:
        snapshots_failed += 1
    stop = threading.Event()

    def sample():
        nonlocal snapshots_failed
        while not stop.wait(0.1):
            values = process_snapshot(pids)
            if values:
                peaks.append(max(rss for _, rss in values.values()))
            else:
                snapshots_failed += 1

    thread = threading.Thread(target=sample, daemon=True)
    thread.start()
    report = {}
    try:
        yield report
    finally:
        stop.set()
        thread.join(timeout=3)
        if thread.is_alive():
            raise RuntimeError("resource sampler did not stop")
        db_after = process_snapshot(pids)
        after = resource.getrusage(resource.RUSAGE_SELF)
        if db_after:
            peaks.append(max(rss for _, rss in db_after.values()))
        else:
            snapshots_failed += 1
        db_cpu = None
        if db_before and db_after and all(db_after[pid][0] >= db_before[pid][0] for pid in pids):
            db_cpu = sum(db_after[pid][0] - db_before[pid][0] for pid in pids)
        report.update({
            "python_process_cpu_ns": int((after.ru_utime + after.ru_stime - before.ru_utime - before.ru_stime) * 1e9),
            "python_process_lifetime_peak_rss_bytes": after.ru_maxrss * (1 if platform.system() == "Darwin" else 1024),
            "pg_backend_cpu_ns_from_ps": db_cpu,
            "pg_backend_max_individual_sampled_rss_bytes": max(peaks) if peaks else None,
            "pg_backend_samples_interval_ms": 100,
            "pg_backend_successful_snapshots": len(peaks),
            "pg_backend_failed_snapshots": snapshots_failed,
            "pg_backend_count": len(pids),
        })


def scenario(connections, workload, sql, grace, cap, replicas, turn_ms, sweep_ms):
    recorder = Recorder()
    adapters = [AdapterPool(connections[index * 4:(index + 1) * 4]) for index in range(replicas)]
    owners = {session: adapters[index % replicas] for _, session, index in workload}
    teams = {session: team for team, session, _ in workload}
    team_ids = sorted(set(teams.values()))
    started = set()
    live = {}
    active = Counter()
    team_peaks = Counter()
    peak = 0
    sweep_number = 0
    requested = time.perf_counter_ns()
    deadline = requested + 120_000_000_000
    next_sweep = requested + sweep_ms * 1_000_000
    turns_ns = turn_ms * 1_000_000

    def submit_claim(session):
        return claim(owners[session], sql, grace, cap, recorder, teams[session], session)

    def release(session):
        with owners[session].borrow() as conn:
            recorder.timed("release", lambda: conn.query(sql["release"], session))

    def wake(team, index):
        with adapters[index % replicas].borrow() as conn:
            rows = recorder.timed("wakeable", lambda: conn.query(sql["wakeable"], team, cap, grace))
        return [row[0] for row in rows]

    with concurrent.futures.ThreadPoolExecutor(max_workers=replicas * 4) as executor:
        def dispatch(sessions):
            nonlocal peak
            pending = {executor.submit(submit_claim, session): session for session in sessions}
            for future in concurrent.futures.as_completed(pending):
                session = pending[future]
                accepted, at = future.result()
                if not accepted:
                    continue
                require(session not in started, "duplicate start")
                started.add(session)
                live[session] = at + turns_ns
                team = teams[session]
                active[team] += 1
                require(active[team] <= cap, "slot cap exceeded")
                team_peaks[team] = max(team_peaks[team], active[team])
                peak = max(peak, len(live))
                recorder.add("queue_to_claim", db_queue_ns=at - requested)

        dispatch(list(teams))
        while len(started) < len(workload) or live:
            now = time.perf_counter_ns()
            if now > deadline:
                raise RuntimeError("bounded workload exceeded deadline")
            due = [session for session, finish in live.items() if finish <= now]
            if due:
                list(executor.map(release, due))
                for session in due:
                    del live[session]
                    active[teams[session]] -= 1
            if len(started) < len(workload) and now >= next_sweep:
                rows = list(executor.map(lambda team: wake(team, sweep_number), team_ids))
                dispatch([session for batch in rows for session in batch])
                sweep_number += 1
                next_sweep = time.perf_counter_ns() + sweep_ms * 1_000_000
            if len(started) == len(workload) and not live:
                break
            next_event = min([next_sweep, *live.values()] if len(started) < len(workload) else list(live.values()))
            time.sleep(max(0, min((next_event - time.perf_counter_ns()) / 1e9, 0.1)))
    elapsed = time.perf_counter_ns() - requested
    require(len(started) == len(workload) and not any(active.values()), "incomplete workload")
    return recorder.samples, {
        "completed": len(started), "wall_ns": elapsed,
        "throughput_sessions_per_s": len(started) / (elapsed / 1e9),
        "peak_held_slots": peak, "peak_held_slots_per_teammate": max(team_peaks.values()),
        "sweeps": sweep_number,
    }


def source_provenance(repo, revision):
    if not (repo / ".git").exists():
        return "supplied_snapshot"
    actual = command(["git", "-C", str(repo), "rev-parse", "HEAD"]).stdout.strip()
    clean = command(["git", "-C", str(repo), "diff", "--quiet", "--no-ext-diff", "HEAD", "--", ADAPTER, CORE, MIGRATION], check=False)
    require(actual == revision and clean.returncode == 0, "source revision does not match the clean adapter files")
    return "verified_checkout"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, required=True)
    parser.add_argument("--revision", required=True, help="exact source revision; hashes also recorded")
    parser.add_argument("--teammates", type=int, default=4)
    parser.add_argument("--sessions", type=int, default=6)
    parser.add_argument("--replicas", type=int, default=2)
    parser.add_argument("--turn-ms", type=int, default=1000)
    parser.add_argument("--sweep-ms", type=int, default=5000)
    args = parser.parse_args()
    if not (REVISION.fullmatch(args.revision) and 1 <= args.teammates <= 8 and 1 <= args.sessions <= 12
            and 1 <= args.replicas <= 4 and 20 <= args.turn_ms <= 1000 and 50 <= args.sweep_ms <= 5000):
        parser.error("invalid revision or bounded scenario")
    # Remove PG configuration inherited by this process before loading libpq.
    for name in tuple(os.environ):
        if name.startswith("PG"):
            os.environ.pop(name)
    provenance = source_provenance(args.repo, args.revision)
    sql, grace, cap, migration, hashes = load_adapter(args.repo)
    with scratch_cluster() as (pq, socket):
        with pq.connect(socket, "rox_bench", "bench_runner") as initial:
            workload = setup(initial, migration, args.teammates, args.sessions)
            version = initial.query("SHOW server_version")[0][0]
            connections = []
            try:
                for _ in range(args.replicas * 4):
                    connection = pq.connect(socket, "rox_bench", "bench_runner")
                    connections.append(connection)
                    connection.query("SET statement_timeout='5s'")
                with resources([conn.pid for conn in connections]) as resource_report:
                    samples, measurement = scenario(connections, workload, sql, grace, cap, args.replicas,
                                                    args.turn_ms, args.sweep_ms)
                leftover = int(initial.query("SELECT count(*) FROM agent_session_fanout_slot WHERE claimed_at IS NOT NULL OR waiting_since IS NOT NULL")[0][0])
                require(leftover == 0, "leftover held or waiting slots")
                measurement["leftover_slots"] = leftover
            finally:
                for connection in connections:
                    connection.close()
    # Report only after the private cluster shutdown has been verified.
    dataset = {"schema_version": 1, "revision": args.revision, "kind": "synthetic_pg_sql_fixture", "samples": samples}
    print(json.dumps({
        "evidence": dataset,
        "ranking": rank(dataset, set(OPS)),
        "source_sha256": hashes,
        "source_provenance": provenance,
        "scenario": {"teammates": args.teammates, "sessions_per_teammate": args.sessions,
                     "replicas": args.replicas, "connections_per_replica": 4,
                     "cap_per_teammate": cap, "turn_ms": args.turn_ms, "sweep_ms": args.sweep_ms},
        "environment": {"os": platform.system(), "arch": platform.machine(), "logical_cpus": os.cpu_count(),
                        "postgres": version},
        "measurement": measurement,
        "process_resources": resource_report,
        "scratch_cleanup_verified": True,
        "unmeasured": ["full_rox_service", "operation_exclusive_cpu", "operation_peak_memory", "LLM_cost",
                       "external_effects", "sandbox", "production_capacity"],
    }, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
