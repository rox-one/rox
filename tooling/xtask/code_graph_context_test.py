#!/usr/bin/env python3
"""Exercise the local graph context CLI against small committed Git fixtures."""

import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("code_graph_context.py")
FAKE_JUST = """#!/usr/bin/env python3
import json
import os
import sys
assert sys.argv[1:3] == ["x", "code-graph"]
query = sys.argv[3]
args = sys.argv[4:]
assert "--json" in args
def flag(name):
    return args[args.index(name) + 1]
if query == "impact":
    answer = {
        "base": flag("--base"), "head": flag("--head"),
        "changed": [{"id": "private-evidence"}], "new_effects": [],
        "removed_effects": [], "surfaces": {"route": [{"id": "route:GET /demo"}]},
        "reachable_effects": {}, "tests": {
            "run": [{"package": "fixture", "tests": [{"id": "test:example"}]}],
            "whole": [], "maybe": [], "remote": [], "uncovered": [],
        },
        "unknown": dict.fromkeys(["unmodelled_files", "loose_files", "gaps",
                                  "common_names", "unreferenced"], []),
    }
    if os.environ.get("TEST_BAD_GRAPH"):
        answer["head"] = "wrong"
elif query == "explain":
    assert args[-2:] == ["--", "planned#node"]
    answer = ["planned node evidence"]
elif query == "overlap":
    assert args[-3] == flag("--base")
    answer = {"base": flag("--base"), "branches": [{"commit": c} for c in args[-2:]],
              "overlaps": [{"same_files": ["fixture.rs"]}], "unknown": []}
else:
    raise AssertionError(query)
print(json.dumps(answer))
"""


@unittest.skipUnless(os.name == "posix", "private worktree metadata requires POSIX")
class ContextTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.repo = self.root / "repo"
        self.repo.mkdir()
        self.git("init", "-q")
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@example.invalid")
        graph = self.repo / "tooling/xtask/crates/xtask_code_graph"
        graph.mkdir(parents=True)
        (graph / "rules.toml").write_text("fixture")
        (self.repo / "Cargo.lock").write_text("fixture")
        self.commit("base")
        self.git("branch", "base")
        self.git("checkout", "-qb", "peer")
        (self.repo / "peer.txt").write_text("peer")
        self.commit("peer")
        self.peer = self.git("rev-parse", "HEAD")
        self.git("checkout", "-qb", "task", "base")
        self.bin = self.root / "bin"
        self.bin.mkdir()
        fake = self.bin / "just"
        fake.write_text(FAKE_JUST)
        fake.chmod(0o700)
        self.env = dict(os.environ, PATH=str(self.bin) + os.pathsep + os.environ["PATH"])

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.repo, text=True).strip()

    def commit(self, message):
        self.git("add", ".")
        self.git("commit", "-qm", message)

    def cli(self, *args, ok=True):
        result = subprocess.run(
            [sys.executable, str(SCRIPT), *args], cwd=self.repo, env=self.env,
            capture_output=True, text=True, timeout=30
        )
        self.assertEqual(result.returncode == 0, ok, result.stderr)
        self.assertNotIn("private-evidence", result.stdout + result.stderr)
        return Path(result.stdout.strip()) if ok else result

    def test_before_after_read_and_stale(self):
        (self.repo / "existing.rs").write_text("prior edits")
        self.commit("existing")
        previous = self.git("rev-parse", "HEAD")
        path = self.cli("before", "--base", "base", "--peer", "peer", "--node", "planned#node")
        self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(path.parent.stat().st_mode), 0o700)
        self.assertEqual(path.parent.parent, (self.repo / ".git").resolve())
        baseline = json.loads(path.read_text())
        self.assertEqual(baseline["before"]["planned_nodes"][0]["explanation"], ["planned node evidence"])
        self.assertEqual(baseline["peer_commits"], [self.peer])
        self.assertEqual(self.cli("read"), path)

        (self.repo / "fixture.rs").write_text("new edits")
        self.cli("read", ok=False)
        self.cli("after", ok=False)
        self.commit("task")
        self.cli("read", ok=False)
        self.git("branch", "-f", "peer", "base")
        self.assertEqual(self.cli("after"), path)
        report = json.loads(path.read_text())
        self.assertEqual(report["phase"], "after")
        self.assertEqual(report["current"]["since_before"]["base"], previous)
        self.assertEqual(report["current"]["impact"]["tests"]["run"][0]["tests"][0]["id"], "test:example")
        self.assertEqual(report["current"]["overlap"]["report"]["branches"][1]["commit"], self.peer)
        self.assertEqual(report["required_ci"], "unchanged")
        self.assertFalse(report["complete_runtime_coverage"])
        self.assertEqual(self.cli("read"), path)
        self.git("branch", "-f", "base", "HEAD")
        self.cli("read", ok=False)

    def test_bad_output_does_not_replace_checkpoint(self):
        path = self.cli("before", "--base", "base")
        prior = path.read_bytes()
        self.env["TEST_BAD_GRAPH"] = "1"
        self.cli("after", ok=False)
        self.assertEqual(path.read_bytes(), prior)

    def test_linked_worktree_has_separate_context(self):
        original = self.cli("before", "--base", "base")
        linked = self.root / "linked"
        self.git("worktree", "add", "-qb", "linked", str(linked), "base")
        self.repo = linked
        self.cli("read", ok=False)
        second = self.cli("before", "--base", "base")
        self.assertNotEqual(second, original)
        self.assertTrue(original.exists())


if __name__ == "__main__":
    unittest.main()
