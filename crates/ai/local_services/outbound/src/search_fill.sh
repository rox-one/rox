# Queue everything that existed before search was loaded, one kind after another.
# Runs inside the indexer's container, so its key never leaves it.
set -eu
base="http://localhost:${PORT:-8080}/internal/backfill"

ask() {
    # Through the standard input: arguments are visible to the whole computer.
    printf 'x-internal-auth-key: %s\n' "$INTERNAL_API_KEY" |
        curl -fsS -m 30 -H @- -H 'content-type: application/json' "$@"
}

for kind in "$@"; do
    job=$(ask -d '{}' "$base/$kind" | sed -n 's/.*"job_id":"\([^"]*\)".*/\1/p')
    while state=$(ask "$base/$job"); do
        case $state in
        *'"status":"running"'*) sleep 1 ;;
        *'"status":"completed"'*) break ;;
        *)
            echo "$kind: $state" >&2
            exit 1
            ;;
        esac
    done
done
