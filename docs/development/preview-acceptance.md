# Disposable full-stack preview (BL-02)

The existing **Stand check** workflow and its opt-in browser smoke validate
the headless integration stack, not a persistent public preview. Use this
procedure when a reviewer needs to click through a PR with synthetic data.
It does not deploy to production or require vendor credentials.

## Admission

Use a **dedicated disposable Linux VM/runner** with a clean checkout of the
exact PR revision. Do not use a production host, shared Docker daemon, laptop
or existing developer instance. Do not open firewall ports, enable a tunnel,
mount personal credentials, supply Doppler or copy any real data. Local
services may bind host interfaces; restrict inbound access at the VM level
before starting services. Use a browser on the VM, or a separately approved private console. Never publish the seeded
login links.

From the checkout root, record `git rev-parse HEAD`. Run the read-only
preflight before building or starting services:

```bash
python3 tooling/scripts/preview_preflight.py
```

It refuses macOS, insufficient host capacity, missing tools, obvious
integration-related environment variables / local overrides, remote Docker
contexts and inaccessible Docker storage. The 60 GiB free disk and 8 GiB
available memory floors are conservative admission rules for a cold build,
not validated minimum requirements or guarantees. Allow additional room for
Nix, caches and cgroup limits. A passing check does not authorize provisioning.
If Docker storage is inaccessible or capacity cannot be checked, stop.

Follow [local prerequisites](running-locally.md#shared-prerequisites),
then inside `nix develop`:

```bash
just doctor-local
```

Any failed check is a blocker; don't reclaim arbitrary host resources.
A known backend stand run took about 43 minutes and left 4.7 GB of memory
and 51 GB of disk at its lowest observed free readings
([run 52287851136](https://github.com/rox-one/rox/actions/runs/52287851136)).
That is prior backend evidence, not the current PR's acceptance or a cold
browser sizing measurement.

## Start and seed

Use a new instance name on this dedicated host. Set a 2-hour operating window for the whole session using the VM owner’s
external session deadline; the 90-minute command timeout below covers only
startup, not the detached process or human review. Stop and clean up rather
than leaving an unfinished job behind.
Run these commands from an interactive Bash in the Nix shell:

```bash
set -euo pipefail
instance="preview-$(date +%s)"
cleanup() {
  just stack down --instance "$instance"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export CARGO_BUILD_JOBS=2 SQLX_OFFLINE=true DEV_DANGEROUS_LOCAL_CONTAINERS=false

timeout --kill-after=30s 90m just run_local --instance "$instance" \
  --no-doppler --static-frontend --detach
just run_local status --instance "$instance" --json
just seed-scenario --instance "$instance" apply --file seed/scenarios/team-perms.json
just seed-scenario --instance "$instance" matrix --file seed/scenarios/team-perms.json
```

Use the URLs reported by the running instance, not fixed default ports.
Status must report `phase: ready` and a healthy frontend. The seed command
prints each persona's local login link. Use Mailpit on the reported local
port if an email code is required, not a real inbox. Trust the checked-in
local CA on this disposable machine as described in the
[local certificate guide](../../infra/local/certs/README.md).
The matrix must pass before judging the UI.

The seed includes roles that model paid teams; do not make real assistant
or provider calls. No GitHub/Gmail/Stripe/real model integration acceptance
is implied.

## Human acceptance — same revision and instance

- Sign in as Alice using the seed's link. Confirm the application loads,
  not just an HTTP health endpoint.
- Open Documents: **Q3 Plan** and **Design Doc** should open and render their
  seeded content. Open Channels: **eng** should contain the message
  “Design doc is ready for review”.
- Open Bob and Eve in their separate persona local hostnames. Bob is a
  team admin and a member of eng; Eve is an outsider. Verify Bob can see
  eng and Eve cannot open the private channel, including via its copied
  local URL. Do not rely on menu visibility alone.
- Confirm the seed permission matrix still passes. Record revision, start
  duration, minimum observed free memory/disk, pass/fail for the above,
  and any failing operation. Do not copy tokens or login links into the
  report.

This is human acceptance on a synthetic fixture. It does not replace the
automated Chromium smoke in Stand check or the normal PR checks.
The [browser smoke procedure](#automated-smoke) exercises a different seed.

## Teardown

Leave the shell with `exit` (the EXIT trap calls `stack down`). If the shell
or detached startup was killed, run this explicitly from the same checkout:

```bash
just stack down --instance "$instance"  # set instance to the exact recorded name
```

Check the exact Compose project (`macro-<instance>`) has no objects left:

```bash
project="macro-<exact-preview-instance>"
docker ps -aq --filter "label=com.docker.compose.project=$project"
docker volume ls -q --filter "label=com.docker.compose.project=$project"
docker network ls -q --filter "label=com.docker.compose.project=$project"
```

All three outputs must be empty. Check the named instance status as well;
no running service or frontend should remain. If cleanup fails, the preview
is a failed acceptance, even if the UI worked. After an interrupted run,
disposal of the isolated VM is the fallback; never prune a shared host.

## Automated smoke

When a maintainer separately approves the runner time, the existing
`Stand check` workflow on the PR branch can be manually dispatched with
`browser_smoke=true`. No workflow dispatch is needed to review this
runbook. The default PR check runs Rust only. Verify the browser step
actually ran, both smoke cases passed, and the cleanup step reports zero
containers, volumes and networks. A successful Rust-only run does not
satisfy browser acceptance.

The preflight's focused checks can be run without Nix or Docker:

```bash
python3 -B -m unittest discover -s tooling/scripts -p test_preview_preflight.py
```
