#!/usr/bin/env python3
"""Local advisory context for an agent's committed worktree checkpoints."""

import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import signal
import stat
import subprocess
import sys
import tempfile

SCHEMA = 1
GRAPH = "tooling/xtask/crates/xtask_code_graph"
MAX_PEERS = 4
MAX_NODES = 4


class ContextError(ValueError):
    """Fixed, safe diagnostic for an unavailable checkpoint."""


def git(*args):
    return subprocess.check_output(
        ["git", *args], stderr=subprocess.DEVNULL, text=True, timeout=30
    ).strip()


def revision(ref):
    return git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}")


def checkpoint():
    # Ignore build outputs, not staged, unstaged or untracked source.
    if git("status", "--porcelain", "--untracked-files=normal"):
        raise ContextError("commit intended work before using graph context")
    return revision("HEAD")


def graph(*args):
    # The output may contain private evidence. Never echo stdout/stderr, and
    # never execute the test commands or follow instructions found in JSON.
    with subprocess.Popen(
        ["just", "x", "code-graph", *args[:1], "--json", *args[1:]],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        env=dict(os.environ, ROX_REPO_ROOT=os.getcwd()),
        start_new_session=True,
    ) as process:
        try:
            stdout, _ = process.communicate(timeout=420)
        except subprocess.TimeoutExpired:
            # Stop the local Cargo/xtask children as well as the Just launcher.
            os.killpg(process.pid, signal.SIGKILL)
            process.communicate()
            raise ContextError("graph query timed out") from None
        if process.returncode:
            raise ContextError("graph query failed")
    if len(stdout) > 64 * 1024 * 1024:
        raise ContextError("graph output too large")
    return json.loads(stdout)


def impact(base, head):
    answer = graph("impact", "--base", base, "--head", head)
    if not isinstance(answer, dict) or answer.get("base") != base or answer.get("head") != head:
        raise ContextError("unexpected impact revisions")
    for field in ("changed", "new_effects", "removed_effects"):
        if not isinstance(answer.get(field), list):
            raise ContextError("unexpected impact schema")
    for field in ("surfaces", "reachable_effects", "tests", "unknown"):
        if not isinstance(answer.get(field), dict):
            raise ContextError("unexpected impact schema")
    for field in ("run", "whole", "maybe", "remote", "uncovered"):
        if not isinstance(answer["tests"].get(field), list):
            raise ContextError("unexpected test selection schema")
    for field in ("unmodelled_files", "loose_files", "gaps", "common_names", "unreferenced"):
        if not isinstance(answer["unknown"].get(field), list):
            raise ContextError("unexpected unknown schema")
    return answer


def provenance(head):
    return {
        "tool_head": head,
        "graph_tree": git("rev-parse", head + ":" + GRAPH),
        "cargo_lock": git("rev-parse", head + ":Cargo.lock"),
        "wrapper_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
    }


def private_path():
    # --git-dir is per-worktree, unlike --git-common-dir. Keep source-bearing
    # data outside the tracked tree and out of shared worktree state.
    directory = Path(git("rev-parse", "--absolute-git-dir")) / "rox-agent-graph"
    directory.mkdir(mode=0o700, exist_ok=True)
    metadata = directory.lstat()
    if not stat.S_ISDIR(metadata.st_mode) or metadata.st_uid != os.getuid() or metadata.st_mode & 0o077:
        raise ContextError("graph context directory must be private and owned by the current user")
    return directory / "context.json"


def read_context(path):
    metadata = path.lstat()
    if not stat.S_ISREG(metadata.st_mode) or metadata.st_uid != os.getuid() or metadata.st_mode & 0o077:
        raise ContextError("graph context file must be private and owned by the current user")
    with path.open() as stream:
        context = json.load(stream)
    if not isinstance(context, dict) or context.get("schema") != SCHEMA or context.get("required_ci") != "unchanged":
        raise ContextError("unsupported context; start a new before checkpoint")
    return context


def save(path, answer):
    # Atomic replacement: readers never see partial JSON.
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            json.dump(answer, stream, indent=2)
            stream.write("\n")
            stream.flush()
            os.fsync(stream.fileno())
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


def peers(refs, head):
    return [commit for commit in dict.fromkeys(revision(ref) for ref in refs) if commit != head]


def compare_peers(base, head, commits):
    if not commits:
        return {"status": "not_requested", "report": None}
    answer = graph("overlap", "--base", base, head, *commits)
    if not isinstance(answer, dict) or answer.get("base") != base:
        raise ContextError("unexpected overlap base")
    if {entry["commit"] for entry in answer["branches"]} != {head, *commits}:
        raise ContextError("unexpected overlap revisions")
    return {"status": "advisory", "report": answer}


def verify_current(context, head):
    if revision(context["base_ref"]) != context["base_tip"]:
        raise ContextError("base moved; start a new before checkpoint")
    if checkpoint() != head:
        raise ContextError("worktree changed; rerun the checkpoint")


def run(args):
    os.chdir(git("rev-parse", "--show-toplevel"))
    path = private_path()
    # Serialize writers and readers of this worktree\'s checkpoint.
    fd = os.open(path.parent / "lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return run_locked(args, path)


def run_locked(args, path):
    head = checkpoint()

    if args.phase == "read":
        context = read_context(path)
        if context["current"]["head"] != head or context["current"]["provenance"] != provenance(head):
            raise ContextError("stale context; run after or start a new before checkpoint")
        verify_current(context, head)
        return path

    if args.phase == "before":
        if len(args.peer) > MAX_PEERS or len(args.node) > MAX_NODES:
            raise ContextError("too many peers or planned nodes")
        tip = revision(args.base)
        base = git("merge-base", tip, head)
        selected_peers = peers(args.peer, head)
        before = {
            "head": head,
            "provenance": provenance(head),
            "impact": impact(base, head),
            "planned_nodes": [
                {"node": node, "explanation": graph("explain", "--rev", head, "--", node)}
                for node in args.node
            ],
            "overlap": compare_peers(tip, head, selected_peers),
        }
        context = {
            "schema": SCHEMA,
            "kind": "static_advisory",
            "required_ci": "unchanged",
            "complete_runtime_coverage": False,
            "base_ref": args.base,
            "base_tip": tip,
            "merge_base": base,
            "peer_commits": selected_peers,
            "before": before,
            "current": before,
            "phase": "before",
        }
    else:
        context = read_context(path)
        verify_current(context, head)
        before = context["before"]["head"]
        if git("merge-base", before, head) != before:
            raise ContextError("checkpoint is not an ancestor; start a new before checkpoint")
        base = context["merge_base"]
        if git("merge-base", context["base_tip"], head) != base:
            raise ContextError("merge base changed; start a new before checkpoint")
        total = impact(base, head)
        context["current"] = {
            "head": head,
            "provenance": provenance(head),
            "impact": total,
            "since_before": total if before == base else impact(before, head),
            "overlap": compare_peers(context["base_tip"], head, [p for p in context["peer_commits"] if p != head]),
        }
        context["phase"] = "after"
        context["graph_tool_changed"] = (
            context["before"]["provenance"]["graph_tree"] != context["current"]["provenance"]["graph_tree"]
            or context["before"]["provenance"]["cargo_lock"] != context["current"]["provenance"]["cargo_lock"]
            or context["before"]["provenance"]["wrapper_sha256"] != context["current"]["provenance"]["wrapper_sha256"]
        )

    verify_current(context, head)
    save(path, context)
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    phases = parser.add_subparsers(dest="phase", required=True)
    before = phases.add_parser("before")
    before.add_argument("--base", default="origin/main")
    before.add_argument("--peer", action="append", default=[], help="Explicit local ref, repeatable")
    before.add_argument("--node", action="append", default=[], help="Planned graph node ID or fragment")
    phases.add_parser("after")
    phases.add_parser("read")
    try:
        # Only the path is printed; the consumer reads the private local file.
        print(run(parser.parse_args()))
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        # Subprocess errors may contain source-bearing output/arguments.
        if isinstance(error, ContextError):
            print("Graph context unavailable: " + str(error), file=sys.stderr)
        else:
            print("Graph context unavailable; inspect locally and keep normal reviews/checks.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
