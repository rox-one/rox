#!/usr/bin/env python3
"""Read-only admission check for a disposable local-stack preview host."""
import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path

GIB = 1024**3
# Conservative cold-build admission floors, not measured peak requirements.
MIN_DISK = 60 * GIB
MIN_MEMORY = 8 * GIB


def inspect(root, environ, system, which, available, memory, docker_host, docker_ok):
    errors = []
    if system != "Linux":
        return ["Full-stack preview requires Linux (native service binaries)."]
    if not (root / "Cargo.toml").is_file() or not (root / "justfile").is_file():
        errors.append("Run from the root of a clean disposable checkout.")
    for name in ("nix", "docker"):
        if not which(name):
            errors.append(f"{name} is missing; install prerequisites on the disposable host.")
    # Check each relevant filesystem, including Docker storage reported by the
    # daemon. A remote daemon is not an allowed preview target.
    for path in (root, Path("/nix/store")):
        if path.exists() and available(path) < MIN_DISK:
            errors.append(f"{path}: less than 60 GiB free; cold build admission refused.")
    if memory() < MIN_MEMORY:
        errors.append("Less than 8 GiB available memory; cold build admission refused.")
    # Check names only: never print or read credential values. A clean user and
    # checkout with no credential files are still required (not a security scan).
    prefixes = ("AWS_", "DOPPLER_", "GOOGLE_", "GITHUB_", "MICROSOFT_",
                "STRIPE_", "OPENAI_", "ANTHROPIC_", "OPENROUTER_",
                "CAPSOLVER_", "PIPEDREAM_", "COMPOSIO_", "NANGO_", "ROX_LOCAL_CONNECTOR")
    found = sorted(k for k in environ if k.startswith(prefixes))
    if found:
        errors.append("Inherited integration variables must be unset: " + ", ".join(found))
    if any((root / p).exists() for p in (".env", "local.env", ".env.local")):
        errors.append("Checkout contains an environment override; use a clean checkout.")
    if not errors:
        host = (docker_host() if environ.get("DOCKER_CONTEXT") else
                environ.get("DOCKER_HOST") or docker_host())
        if not host or not host.startswith("unix://"):
            errors.append("Docker endpoint must be a local Unix socket.")
        else:
            storage = docker_ok()
            if not storage:
                errors.append("Local Docker daemon is unavailable.")
            elif not Path(storage).is_dir():
                errors.append("Docker storage filesystem cannot be inspected on this host.")
            elif available(Path(storage)) < MIN_DISK:
                errors.append("Docker storage: less than 60 GiB free.")
    return errors


def memory_available():
    with open("/proc/meminfo", encoding="ascii") as f:
        for line in f:
            if line.startswith("MemAvailable:"):
                return int(line.split()[1]) * 1024
    raise RuntimeError("MemAvailable missing from /proc/meminfo")


def docker_query(*args):
    try:
        # Only read daemon metadata; no pulls, starts, or config changes.
        return subprocess.check_output(
            ["docker", *args], text=True, stderr=subprocess.DEVNULL, timeout=10
        ).strip()
    except (OSError, subprocess.SubprocessError):
        return None


def main():
    try:
        errors = inspect(
            Path.cwd(), os.environ, platform.system(), shutil.which,
            lambda path: shutil.disk_usage(path).free, memory_available,
            lambda: docker_query("context", "inspect", "--format", "{{.Endpoints.docker.Host}}"),
            lambda: docker_query("info", "--format", "{{.DockerRootDir}}"),
        )
    except (OSError, RuntimeError, ValueError):
        print("Preview preflight could not inspect local host capacity.", file=sys.stderr)
        return 1
    if errors:
        for error in errors:
            print("BLOCKED: " + error, file=sys.stderr)
        return 1
    print("Host admission checks passed; run just doctor-local inside nix develop next.")
    print("This is not proof of successful build, isolation, or available Cgroup capacity.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
