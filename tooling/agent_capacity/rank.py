#!/usr/bin/env python3
"""Rank sanitized numeric operation samples; never ingest or export raw traces."""

import argparse
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

MAX_BYTES = 16 * 1024 * 1024
MAX_SAMPLES = 50_000
MAX_VALUE = 2**64 - 1
ID = re.compile(r"[A-Za-z_][A-Za-z0-9_.:-]{0,159}\Z")
REVISION = re.compile(r"[0-9a-f]{40}\Z")
KINDS = {"synthetic_pg_sql_fixture", "isolated_local_workload", "sanitized_profile_export"}
# Keep dimensions separate. Public usage is the existing ai_usage unit
# (picodollars), not customer billing. RSS is a high-water observation.
SUM_METRICS = (
    "wall_ns",
    "cpu_ns",
    "db_queue_ns",
    "db_lock_roundtrip_ns",
    "llm_public_usage_picodollars",
    "external_calls",
)
METRICS = (*SUM_METRICS, "peak_rss_bytes")
# These are the declared code-graph effect names. An actual event must be
# counted explicitly by its producer; a rule match is NOT runtime evidence.
EFFECTS = ("paid_llm", "sends_data", "deletes", "schema_change")


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON field")
        result[key] = value
    return result


def read_json(path: Path):
    with path.open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("input exceeds the size limit")
    return json.loads(raw, object_pairs_hook=unique_object)


def checked_count(value: object) -> int:
    if type(value) is not int or not 0 <= value <= MAX_VALUE:
        raise ValueError("expected a bounded nonnegative integer")
    return value


def allowlist(value: object) -> set[str]:
    if not isinstance(value, list) or not 1 <= len(value) <= 10_000:
        raise ValueError("expected a nonempty bounded operation allowlist")
    if any(not isinstance(item, str) or not ID.fullmatch(item) for item in value):
        raise ValueError("invalid operation identifier")
    if len(set(value)) != len(value):
        raise ValueError("duplicate operation identifier")
    return set(value)


def distribution(values: list[int], total: int, aggregate: str) -> dict:
    if not values:
        return {"observed": 0, "missing": total, aggregate: None, "p50": None, "p95": None, "max": None}
    values.sort()
    size = len(values)
    return {
        "observed": size,
        "missing": total - size,
        aggregate: sum(values) if aggregate == "sum" else values[-1],
        "p50": values[(size * 50 + 99) // 100 - 1],
        "p95": values[(size * 95 + 99) // 100 - 1],
        "max": values[-1],
    }


def rank(dataset: object, operations: set[str], top: int = 15) -> dict:
    if type(top) is not int or not 1 <= top <= 100:
        raise ValueError("top outside bounds")
    if not isinstance(dataset, dict) or set(dataset) != {"schema_version", "revision", "kind", "samples"}:
        raise ValueError("unexpected evidence schema")
    revision = dataset["revision"]
    if (type(dataset["schema_version"]) is not int or dataset["schema_version"] != 1
            or not isinstance(revision, str) or not REVISION.fullmatch(revision)
            or not isinstance(dataset["kind"], str) or dataset["kind"] not in KINDS):
        raise ValueError("invalid evidence metadata")
    samples = dataset["samples"]
    if not isinstance(samples, list) or len(samples) > MAX_SAMPLES:
        raise ValueError("invalid sample list")
    grouped = defaultdict(list)
    ids = set()
    for item in samples:
        if not isinstance(item, dict) or set(item) - {"sample_id", "operation_id", "metrics", "effects"}:
            raise ValueError("unexpected sample field")
        if not {"sample_id", "operation_id", "metrics"} <= item.keys():
            raise ValueError("missing sample field")
        sample_id = checked_count(item["sample_id"])
        if sample_id in ids:
            raise ValueError("duplicate sample identifier")
        ids.add(sample_id)
        operation = item["operation_id"]
        # The caller reviews an independent allowlist, not one extracted from
        # untrusted records. Only those identifiers may appear in the report.
        if not isinstance(operation, str) or operation not in operations:
            raise ValueError("operation is not in the reviewed allowlist")
        values = item["metrics"]
        effects = item.get("effects", {})
        if not isinstance(values, dict) or set(values) - set(METRICS):
            raise ValueError("unexpected metric")
        if not isinstance(effects, dict) or set(effects) - set(EFFECTS):
            raise ValueError("unexpected effect")
        for value in [*values.values(), *effects.values()]:
            if value is not None:
                checked_count(value)
        grouped[operation].append((values, effects))

    evidence = {}
    for operation in sorted(grouped):
        records = grouped[operation]
        total = len(records)
        metrics = {}
        for name in METRICS:
            observed = [values[name] for values, _ in records if values.get(name) is not None]
            metrics[name] = distribution(observed, total, "peak" if name == "peak_rss_bytes" else "sum")
        effects = {}
        for name in EFFECTS:
            observed = [values[name] for _, values in records if values.get(name) is not None]
            effects[name] = distribution(observed, total, "sum")
        evidence[operation] = {"samples": total, "metrics": metrics, "effects": effects}

    def top_rows(section, name, aggregate):
        rows = []
        for operation, record in evidence.items():
            value = record[section][name]
            if value[aggregate] is not None:
                rows.append({"operation_id": operation, "value": value[aggregate],
                             "observed": value["observed"], "missing": value["missing"]})
        return sorted(rows, key=lambda row: (-row["value"], row["operation_id"]))[:top]

    return {
        "schema_version": 1,
        "revision": revision,
        "kind": dataset["kind"],
        "samples": len(samples),
        "top": top,
        "operations": evidence,
        "top_metrics": {name: top_rows("metrics", name, "peak" if name == "peak_rss_bytes" else "sum")
                        for name in METRICS},
        "top_effects": {name: top_rows("effects", name, "sum") for name in EFFECTS},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", type=Path)
    parser.add_argument("--allowlist", required=True, type=Path,
                        help="independently reviewed JSON array of static operation IDs")
    parser.add_argument("--top", type=int, default=15)
    args = parser.parse_args()
    try:
        result = rank(read_json(args.evidence), allowlist(read_json(args.allowlist)), args.top)
    except (OSError, ValueError, RecursionError):
        # Do not echo paths, arbitrary keys, IDs, JSON values or raw errors.
        print("Rejected malformed or unauthorized resource evidence.", file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
