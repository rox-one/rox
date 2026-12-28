set -euo pipefail

# Once a minute, the memory and disk left: what this machine runs out of first
# is what limits the stand. The numbers stay in the log when a run is killed.
started=$(date +%s)
low="$RUNNER_TEMP/stand-low"
watch_machine() {
  local memory disk least_memory=999999999 least_disk=999999999
  while true; do
    memory=$(awk '/^MemAvailable/ { print int($2 / 1024) }' /proc/meminfo)
    disk=$(df --output=avail -m . | tail -n 1 | tr -d ' ')
    least_memory=$((memory < least_memory ? memory : least_memory))
    least_disk=$((disk < least_disk ? disk : least_disk))
    # On a full disk the old numbers survive: an empty file never replaces them.
    if echo "$least_memory $least_disk" 2>/dev/null > "$low.new"; then
      mv "$low.new" "$low"
    fi
    echo "stand, $(($(date +%s) - started)) s: $memory MB memory and $disk MB disk free"
    sleep 60
  done
}
watch_machine &
watch=$!

report() {
  kill "$watch" 2>/dev/null || true
  local memory disk
  read -r memory disk < "$low" || return 0
  {
    echo "Build, start and tests: $(($(date +%s) - started)) s"
    echo "Least free: $memory MB memory, $disk MB disk"
  } | tee -a "$GITHUB_STEP_SUMMARY"
}
trap report EXIT

# Builds every service, starts the stack, adds the made-up people and runs the
# tests against it.
if [[ "${STAND_BROWSER_SMOKE:-false}" == "true" ]]; then
  # The existing local E2E orchestrator seeds once and runs Rust first, then
  # the two authenticated document/channel UI tests in its own local browser.
  # Keep the existing stand removal step time to run, and do not retain
  # screenshots, traces, or an HTML report of the browser session.
  timeout --kill-after=30s 120m just local-e2e-all tests/e2e/local-smoke.spec.ts \
    --project=local-chromium --workers=1 --retries=0 --trace=off --reporter=list
else
  just local-e2e-rust
fi
