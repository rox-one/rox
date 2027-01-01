#!/usr/bin/env bash
# Build and sign the exact archive Pulumi publishes to native clients.
set -euo pipefail

if [ -z "${DOPPLER_TOKEN:-}" ]; then
  echo "MACOS_RELEASE_DOPPLER_TOKEN must grant read access to macos-release/prd" >&2
  exit 1
fi

script_dir="$(\cd "$(dirname "$0")" && pwd)"
repo_root="$(\cd "$script_dir/../../.." && pwd)"
dist="${1:?expected the web dist directory}"
keys="$repo_root/apps/web/tauri/bundle-signing-keys.json"
desktop_release="$repo_root/apps/web/tauri/desktop-release.json"

active_key_id="$(jq -er '.activeKeyId | strings | select(length > 0)' "$keys")"
public_key="$(jq -er --arg id "$active_key_id" '.keys[] | select(.id == $id) | .publicKey | strings | select(length > 0)' "$keys")"
desktop_public_key="$(jq -er '.publicKey | strings | select(length > 0)' "$desktop_release")"
if [ "$public_key" != "$desktop_public_key" ]; then
  echo "The active bundle key must match the protected desktop updater signing key" >&2
  exit 1
fi

umask 077
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
archive_root="$work/archive"
archive="$work/app-archive.zip"
mkdir -p "$archive_root"

# A retry must never put a previous archive inside the next one.
rm -f "$dist/app-archive.zip" "$dist/app-archive.zip.sig"
cp -R "$dist/." "$archive_root/"
find "$archive_root" -type f \( -name 'cache_wasm_bg*.wasm.br' -o -name '*.map' \) -delete
rm -rf "$archive_root/web-hosted"
if find "$archive_root" -type l -print -quit | grep -q .; then
  echo "The native bundle archive must not contain symbolic links" >&2
  exit 1
fi
(\cd "$archive_root" && zip -X -q -r "$archive" .)

credentials="$work/credentials"
mkdir -p "$credentials"
curl --fail --silent --show-error --retry 3 \
  --header "Authorization: Bearer $DOPPLER_TOKEN" \
  'https://api.doppler.com/v3/configs/config/secrets/download?project=macos-release&config=prd&format=json&secrets=TAURI_SIGNING_PRIVATE_KEY,TAURI_SIGNING_PRIVATE_KEY_PASSWORD' \
  > "$credentials/secrets.json"
jq -jer '.TAURI_SIGNING_PRIVATE_KEY | strings | select(length > 0)' \
  "$credentials/secrets.json" > "$credentials/updater.key"
export TAURI_SIGNING_PRIVATE_KEY_PATH="$credentials/updater.key"
TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(jq -r '.TAURI_SIGNING_PRIVATE_KEY_PASSWORD // ""' "$credentials/secrets.json")"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD

nix shell --inputs-from "$repo_root" nixpkgs#cargo-tauri --command \
  cargo-tauri signer sign "$archive"
signature="$(tr -d '\r\n' < "$archive.sig")"
if [ -z "$signature" ]; then
  echo "The bundle signer produced no signature" >&2
  exit 1
fi

printf '%s' "$public_key" | base64 --decode > "$credentials/minisign.pub"
printf '%s' "$signature" | base64 --decode > "$credentials/archive.minisig"
nix shell --inputs-from "$repo_root" nixpkgs#minisign --command \
  minisign -Vm "$archive" -p "$credentials/minisign.pub" -x "$credentials/archive.minisig"

jq -n --arg keyId "$active_key_id" --arg signature "$signature" \
  '{keyId: $keyId, signature: $signature}' > "$work/app-archive.zip.sig"
install -m 0644 "$archive" "$dist/app-archive.zip"
install -m 0644 "$work/app-archive.zip.sig" "$dist/app-archive.zip.sig"
