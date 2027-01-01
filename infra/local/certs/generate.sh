#!/usr/bin/env bash
# Create this checkout's private local-development CA outside source control.
set -euo pipefail

certs_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
authority_dir="${certs_dir}/../generated/authority"

if [[ -L "$authority_dir" ]]; then
  echo "Local CA directory must not be a symbolic link: $authority_dir" >&2
  exit 1
fi
if [[ -L "$authority_dir/ca-key.pem" || -L "$authority_dir/ca.pem" ]]; then
  echo "Local CA files must not be symbolic links: $authority_dir" >&2
  exit 1
fi

case "${1:-}" in
  "") ;;
  --rotate)
    if [[ -d "$authority_dir" ]]; then
      for entry in "$authority_dir"/* "$authority_dir"/.[!.]* "$authority_dir"/..?*; do
        if [[ ! -e "$entry" && ! -L "$entry" ]]; then
          continue
        fi
        if [[ "$entry" != "$authority_dir/ca-key.pem" && "$entry" != "$authority_dir/ca.pem" ]]; then
          echo "Cannot rotate local CA directory containing $entry" >&2
          exit 1
        fi
      done
      rm -f "$authority_dir/ca-key.pem" "$authority_dir/ca.pem"
      if ! rmdir "$authority_dir"; then
        echo "Cannot rotate non-empty local CA directory: $authority_dir" >&2
        exit 1
      fi
    elif [[ -e "$authority_dir" ]]; then
      echo "Local CA path is not a directory: $authority_dir" >&2
      exit 1
    fi
    ;;
  *)
    echo "Usage: $0 [--rotate]" >&2
    exit 1
    ;;
esac

if [[ -f "$authority_dir/ca-key.pem" && -f "$authority_dir/ca.pem" ]]; then
  exit 0
fi
if [[ -e "$authority_dir" ]]; then
  echo "Local CA directory is incomplete; remove it and retry: $authority_dir" >&2
  exit 1
fi

mkdir -p "$(dirname "$authority_dir")"
if ! mkdir "$authority_dir"; then
  attempt=0
  while [[ "$attempt" -lt 100 ]]; do
    if [[ -f "$authority_dir/ca-key.pem" && -f "$authority_dir/ca.pem" ]]; then
      exit 0
    fi
    sleep 0.1
    attempt=$((attempt + 1))
  done
  echo "Local CA generation did not complete: $authority_dir" >&2
  exit 1
fi
chmod 700 "$authority_dir"

complete=false
cleanup() {
  if [[ "$complete" != true ]]; then
    rm -f "$authority_dir/ca-key.pem" "$authority_dir/ca.pem"
    rmdir "$authority_dir" 2>/dev/null || true
  fi
}
trap cleanup EXIT
umask 077

# LibreSSL (the macOS default `/usr/bin/openssl`) writes EC keys with explicit
# curve parameters and SHA-1 signatures that modern clients reject; prefer an
# OpenSSL 3 binary when one is installed, exactly like issue-host.sh.
resolve_openssl() {
  if [[ -n "${OPENSSL_BIN:-}" && -x "${OPENSSL_BIN}" ]]; then
    printf '%s' "$OPENSSL_BIN"
    return
  fi
  local candidate
  for candidate in /opt/homebrew/opt/openssl@3/bin/openssl /usr/local/opt/openssl@3/bin/openssl; do
    if [[ -x "$candidate" ]]; then
      printf '%s' "$candidate"
      return
    fi
  done
  command -v openssl
}
openssl_bin="$(resolve_openssl)"

"$openssl_bin" genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 \
  -out "$authority_dir/ca-key.pem"
"$openssl_bin" req -new -x509 -key "$authority_dir/ca-key.pem" \
  -out "$authority_dir/ca.pem" -days 3650 \
  -subj "/CN=Rox Local Development CA" \
  -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
  -addext "keyUsage=critical,keyCertSign,cRLSign"
chmod 600 "$authority_dir/ca-key.pem"
chmod 644 "$authority_dir/ca.pem"
complete=true
echo "wrote private local CA in $authority_dir"
