#!/usr/bin/env python3
"""Resource ranking contracts and extraction against the real repository source."""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from measure_fanout_sql import load_adapter
from rank import allowlist, rank

REVISION = "a" * 40
HERE = Path(__file__).resolve().parent


def dataset(samples):
    return {"schema_version": 1, "revision": REVISION, "kind": "synthetic_pg_sql_fixture", "samples": samples}


def sample(index, operation, metrics, effects=None):
    value = {"sample_id": index, "operation_id": operation, "metrics": metrics}
    if effects is not None:
        value["effects"] = effects
    return value


class ResourceRankTests(unittest.TestCase):
    def test_metrics_and_effects_are_separate_and_missing_is_not_zero(self):
        rows = [
            sample(1, "claim", {"wall_ns": 10, "cpu_ns": 1, "peak_rss_bytes": 100}),
            sample(2, "claim", {"wall_ns": 20, "peak_rss_bytes": 200, "llm_public_usage_picodollars": 0}),
            sample(3, "release", {"wall_ns": 25, "cpu_ns": 3}, {"deletes": 0}),
        ]
        result = rank(dataset(rows), {"claim", "release"})
        metrics = result["operations"]["claim"]["metrics"]
        self.assertEqual(metrics["wall_ns"], {"observed": 2, "missing": 0, "sum": 30, "p50": 10, "p95": 20, "max": 20})
        self.assertEqual(metrics["peak_rss_bytes"]["peak"], 200)
        self.assertEqual(metrics["cpu_ns"]["missing"], 1)
        self.assertEqual(metrics["llm_public_usage_picodollars"]["sum"], 0)
        self.assertIsNone(metrics["external_calls"]["sum"])
        self.assertEqual(result["top_metrics"]["cpu_ns"][0]["operation_id"], "release")
        self.assertEqual(result["top_effects"]["deletes"][0]["value"], 0)
        self.assertEqual(result["top_effects"]["paid_llm"], [])

    def test_rejects_non_numeric_unreviewed_or_duplicate_input(self):
        for rows in (
            [sample(1, "unreviewed", {"wall_ns": 1})],
            [sample(1, "claim", {"wall_ns": True})],
            [sample(1, "claim", {"wall_ns": -1})],
            [sample(1, "claim", {"wall_ns": 1.5})],
            [sample(1, "claim", {"secret_prompt": "x"})],
            [sample(1, "claim", {"wall_ns": 1}), sample(1, "claim", {"wall_ns": 2})],
            [sample(1, "claim", {}, {"unknown_effect": 1})],
        ):
            with self.subTest(rows=len(rows)), self.assertRaises(ValueError):
                rank(dataset(rows), {"claim"})
        with self.assertRaises(ValueError):
            allowlist(["person@example.com"])

    def test_cli_and_exact_cost_integer(self):
        with tempfile.TemporaryDirectory() as temporary:
            evidence = Path(temporary) / "samples.json"
            allowed = Path(temporary) / "allowed.json"
            allowed.write_text('["claim","release"]')
            cost = 2**60 + 1
            evidence.write_text(json.dumps(dataset([
                sample(1, "claim", {"llm_public_usage_picodollars": cost}),
                sample(2, "release", {"llm_public_usage_picodollars": 0}),
            ])))
            args = [sys.executable, str(HERE / "rank.py"), str(evidence), "--allowlist", str(allowed), "--top", "1"]
            report = subprocess.run(args, capture_output=True, text=True, check=True)
            data = json.loads(report.stdout)
            self.assertEqual(data["top_metrics"]["llm_public_usage_picodollars"], [
                {"operation_id": "claim", "value": cost, "missing": 0, "observed": 1},
            ])
            evidence.write_text(json.dumps(dataset([sample(0, "private-value-not-allowed", {})])))
            rejected = subprocess.run(args, capture_output=True, text=True)
            self.assertEqual(rejected.returncode, 2)
            self.assertNotIn("private-value-not-allowed", rejected.stdout + rejected.stderr)
            evidence.write_text('{"schema_version":1,"schema_version":2}')
            self.assertEqual(subprocess.run(args, capture_output=True).returncode, 2)


class SourceTests(unittest.TestCase):
    def test_extract_real_adapter_queries_without_a_database(self):
        sql, grace, cap, migration, hashes = load_adapter(HERE.parents[1])
        self.assertIn("pg_advisory_xact_lock", sql["lock"])
        self.assertIn("ORDER BY slot.waiting_since", sql["wakeable"])
        self.assertIn("CREATE INDEX", migration)
        self.assertGreater(float(grace), 0)
        self.assertGreater(cap, 0)
        self.assertEqual(len(hashes), 3)


if __name__ == "__main__":
    unittest.main()
