#!/usr/bin/env bash
# Builds the unsigned Windows installer of the desktop app on Linux, for Google
# Cloud Build (cloudbuild.yaml beside this file) or any Ubuntu 24.04 container.
# It mirrors build_windows_frontend.sh, build_agent_daemon_windows.sh and
# build_windows_installer.sh, with cargo-xwin in place of a Windows machine.
#
# usage: build.sh <commit> <output directory>
set -euo pipefail

commit="$1"
mkdir -p "$2"
out="$(cd "$2" && pwd)"
repository=https://github.com/rox-one/rox
target=x86_64-pc-windows-msvc
work=/build
[[ "$commit" =~ ^[0-9a-f]{40}$ ]] || { echo "Pass a full 40-character commit" >&2; exit 1; }

step() { echo "== $(date -u +%T) $*"; }

step system packages
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends \
  build-essential ca-certificates clang cmake curl git jq libssl-dev lld llvm \
  ninja-build nsis p7zip-full pkg-config python3 unzip xz-utils > /dev/null

step source
mkdir -p "$work"
\cd "$work"
git init -q rox
\cd rox
git fetch -q --depth 1 "$repository" "$commit"
git checkout -q --detach FETCH_HEAD
[ "$(git rev-parse HEAD)" = "$commit" ]

step toolchains
curl -fsSL --retry 5 https://sh.rustup.rs | sh -s -- -y -q --profile minimal --default-toolchain none
export PATH="$HOME/.cargo/bin:$PATH"
channel=$(sed -n 's/^channel = "\(.*\)"/\1/p' rust-toolchain.toml)
export RUSTUP_TOOLCHAIN="$channel"
rustup toolchain install "$channel" --profile minimal --target "$target" --target wasm32-unknown-unknown
bun_version=$(jq -r '.packageManager | ltrimstr("bun@")' package.json)
curl -fsSL --retry 5 -o /tmp/bun.zip "https://github.com/oven-sh/bun/releases/download/bun-v$bun_version/bun-linux-x64.zip"
unzip -q -j /tmp/bun.zip -d /usr/local/bin
bindgen_version=$(grep -A1 '^name = "wasm-bindgen"$' Cargo.lock | sed -n 's/^version = "\(.*\)"/\1/p')
cargo install --quiet --locked cargo-xwin --version 0.25.0
cargo install --quiet --locked tauri-cli --version 2.11.4
cargo install --quiet --locked wasm-pack --version 0.15.2
cargo install --quiet --locked wasm-bindgen-cli --version "$bindgen_version"
cargo install --quiet --locked just --version 1.60.0
# The recipes run builds through `mj`, which only records statistics here.
cat > /usr/local/bin/mj <<'EOF'
#!/usr/bin/env bash
while [ "$1" != -- ]; do shift; done
shift
exec "$@"
EOF
chmod +x /usr/local/bin/mj

step JavaScript packages
bun install --frozen-lockfile > /dev/null

step WASM packages
# Three at a time: each links with a lot of memory.
recipes=$(just --justfile apps/web/justfile --show build-wasm | sed -n 's/^build-wasm: *//p')
[ -n "$recipes" ]
printf '%s\n' $recipes | xargs -P 3 -I{} bash -c \
  'just --justfile apps/web/justfile "$1" > "/tmp/$1.log" 2>&1 || { tail -n 60 "/tmp/$1.log"; exit 255; }' _ {}

step interface
(
  \cd apps/web
  printf production > tauri/src-tauri/.macro-tauri-env
  export VITE_ROX_SELF_HOSTED_ORIGIN=https://app.rox.one
  MODE=production NODE_ENV=production NODE_OPTIONS=--max-old-space-size=8192 bun run --bun build
  bun scripts/cache-wasm/cli.ts package-dist --dist dist
  bun scripts/cache-wasm/cli.ts remove-sidecar --dist dist
  find dist -type f -name '*.map' -delete
  rm -rf dist/web-hosted
  grep -rqF https://app.rox.one dist || { echo "https://app.rox.one is not in dist" >&2; exit 1; }
)

export SQLX_OFFLINE=true AWS_LC_SYS_PREBUILT_NASM=1
export XWIN_ARCH=x86_64 XWIN_CACHE_DIR=/build/xwin

step roxd
# The C runtime goes into roxd here and into the app through tauri-build, which
# fails to link when this flag is set there too.
RUSTFLAGS="-C target-feature=+crt-static" cargo xwin build --release --package macrod_cli --target "$target"
app=apps/web/tauri/src-tauri
mkdir -p "$app/binaries"
cp "target/$target/release/roxd.exe" "$app/binaries/roxd-$target.exe"

step application and installer
# Updates stay off: this build is unsigned and has no update feed.
cat > /tmp/tauri.build.json <<'EOF'
{
  "build": { "beforeBuildCommand": "" },
  "plugins": {
    "desktop-update": { "enabled": false },
    "macro-bundle-updater": { "nativeBuild": 0 }
  },
  "bundle": { "externalBin": ["binaries/roxd"] }
}
EOF
(
  \cd "$app"
  cargo tauri build --runner cargo-xwin --target "$target" --bundles nsis --config /tmp/tauri.build.json
)

step collect
version=$(jq -r .version apps/web/package.json)
mapfile -t installers < <(find apps/web/tauri/target -path '*bundle/nsis/*-setup.exe')
[ "${#installers[@]}" -eq 1 ]
cp "${installers[0]}" "$out/Rox-$version-x86_64-windows-setup.exe"
\cd "$out"
sha256sum -- *.exe | tee windows-SHA256SUMS
step done
