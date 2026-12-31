import { afterEach, expect, test, vi } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const directories: string[] = [];

/** The script checks every package against the committed updater key, read from the repository root. */
function commitUpdaterKey(directory: string) {
  mkdirSync(join(directory, 'apps/web/tauri'), { recursive: true });
  writeFileSync(join(directory, 'apps/web/tauri/desktop-release.json'), JSON.stringify({ publicKey: Buffer.from('test key').toString('base64') }));
}
afterEach(() => {
  vi.unstubAllEnvs();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true });
});

const FIXTURES = [
  { platforms: 'macOS and Linux', targets: ['darwin-aarch64', 'linux-x86_64'], names: ['Rox-test.app.tar.gz', 'Rox-test.AppImage'] },
  {
    platforms: 'macOS, Linux and Windows',
    targets: ['darwin-aarch64', 'linux-x86_64', 'windows-x86_64'],
    names: ['Rox-test.app.tar.gz', 'Rox-test.AppImage', 'Rox-test-x86_64-windows-setup.exe'],
  },
];

test.each(FIXTURES)('publication retries reuse signatures and reject changed package bytes ($platforms)', async ({ targets, names }) => {
  const directory = mkdtempSync(join(tmpdir(), 'macro-signing-retry-'));
  directories.push(directory);
  const bin = join(directory, 'bin');
  const artifacts = join(directory, 'release-artifacts');
  const published = join(directory, 'published');
  const startup = join(directory, 'shell-startup.sh');
  writeFileSync(startup, 'echo "Inherited shell startup executed" >&2\nexit 97\n');
  vi.stubEnv('BASH_ENV', startup);
  vi.stubEnv('ENV', startup);
  for (const path of [bin, artifacts, published]) mkdirSync(path);
  commitUpdaterKey(directory);
  const signature = Buffer.from('previously published signature').toString('base64');
  const signingKey = join(directory, 'expected-signing-key');
  writeFileSync(signingKey, 'test-only-unused-key');
  for (const name of names) {
    writeFileSync(join(artifacts, name), 'immutable package');
    writeFileSync(join(published, name), 'immutable package');
    writeFileSync(join(published, `${name}.sig`), signature);
  }
  for (const target of targets) {
    writeFileSync(join(artifacts, `${target}.release.json`), JSON.stringify({ publicKey: Buffer.from('test key').toString('base64') }));
  }
  const executable = (name: string, body: string) => writeFileSync(join(bin, name), `#!/usr/bin/env bash\nset -euo pipefail\n${body}\n`, { mode: 0o755 });
  executable('curl', `printf '%s' '{"TAURI_SIGNING_PRIVATE_KEY":"test-only-unused-key"}'`);
  executable('base64', `test "$1" = --decode && printf '%s' 'decoded fixture'`);
  executable('gh', `
if [ "$1 $2" = 'release view' ]; then
  printf '%s' "$TEST_RELEASE_ASSETS"
elif [ "$1 $2" = 'release download' ]; then
  patterns=()
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --pattern) patterns+=("$2"); shift 2 ;;
      --dir) destination="$2"; shift 2 ;;
      *) shift ;;
    esac
  done
  for name in "\${patterns[@]}"; do cp "$TEST_PUBLISHED/$name" "$destination/$name"; done
else
  exit 1
fi`);
  // Verification is covered cryptographically by the Rust fixture tests.
  // This mock forbids signing again, the source of the publication retry bug.
  executable('nix', `
cmp "$TAURI_SIGNING_PRIVATE_KEY_PATH" "$TEST_SIGNING_KEY" || { echo 'Signing key bytes changed' >&2; exit 1; }
case "$*" in
  *'cargo-tauri signer sign'*) echo 'Unexpected re-signing' >&2; exit 1 ;;
  *'minisign -Vm'*) echo verified >> "$TEST_VERIFICATIONS" ;;
  *) exit 1 ;;
esac`);
  const script = resolve(dirname(fileURLToPath(import.meta.url)), '../../../tooling/xtask/crates/xtask_workflows/src/workflows/scripts/sign_desktop_updates.sh');
  const run = () => new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
    const child = spawn('bash', [script], {
      cwd: directory,
      // CI's Nix BASH_ENV resets PATH, bypassing the command fixtures.
      env: { ...process.env, BASH_ENV: undefined, ENV: undefined, PATH: `${bin}:${process.env.PATH}`, DOPPLER_TOKEN: 'test-only', RELEASE_TAG: 'v1.0.0', RELEASE_REPOSITORY: 'test/test', TEST_PUBLISHED: published, TEST_SIGNING_KEY: signingKey, TEST_VERIFICATIONS: join(directory, 'verified'), TEST_RELEASE_ASSETS: JSON.stringify({ assets: names.map((name) => ({ name: `${name}.sig` })) }) },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stderr }));
  });
  expect(await run()).toEqual({ code: 0, stderr: '' });
  for (const name of names) expect(readFileSync(join(artifacts, `${name}.sig`), 'utf8')).toBe(signature);
  expect(readFileSync(join(directory, 'verified'), 'utf8').trim().split('\n')).toHaveLength(names.length);
  writeFileSync(join(artifacts, names[0]), 'changed package');
  expect((await run()).code).not.toBe(0);
});

test('publication refuses a Windows installer without its release metadata', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'macro-signing-windows-'));
  directories.push(directory);
  const artifacts = join(directory, 'release-artifacts');
  const bin = join(directory, 'bin');
  for (const path of [bin, artifacts]) mkdirSync(path);
  commitUpdaterKey(directory);
  for (const name of ['Rox-test.app.tar.gz', 'Rox-test.AppImage', 'Rox-test-x86_64-windows-setup.exe']) {
    writeFileSync(join(artifacts, name), 'package');
  }
  for (const target of ['darwin-aarch64', 'linux-x86_64']) {
    writeFileSync(join(artifacts, `${target}.release.json`), JSON.stringify({ publicKey: Buffer.from('test key').toString('base64') }));
  }
  const executable = (name: string, body: string) => writeFileSync(join(bin, name), `#!/usr/bin/env bash\nset -euo pipefail\n${body}\n`, { mode: 0o755 });
  executable('curl', `printf '%s' '{"TAURI_SIGNING_PRIVATE_KEY":"test-only-unused-key"}'`);
  executable('base64', `printf '%s' 'decoded fixture'`);
  executable('gh', `printf '%s' '{"assets":[]}'`);
  executable('nix', 'echo "Nothing may be signed" >&2; exit 1');
  const script = resolve(dirname(fileURLToPath(import.meta.url)), '../../../tooling/xtask/crates/xtask_workflows/src/workflows/scripts/sign_desktop_updates.sh');
  const result = await new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
    const child = spawn('bash', [script], {
      cwd: directory,
      env: { ...process.env, BASH_ENV: undefined, ENV: undefined, PATH: `${bin}:${process.env.PATH}`, DOPPLER_TOKEN: 'test-only', RELEASE_TAG: 'v1.0.0', RELEASE_REPOSITORY: 'test/test' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stderr }));
  });
  expect(result.code).not.toBe(0);
  expect(result.stderr).toContain('Expected one updater artifact for each of release-artifacts/darwin-aarch64.release.json release-artifacts/linux-x86_64.release.json');
  expect(result.stderr).toContain('-x86_64-windows-setup.exe');
});

test('bundle publication signs the exact filtered archive with the active embedded key', () => {
  const directory = mkdtempSync(join(tmpdir(), 'rox-bundle-signing-'));
  directories.push(directory);
  const dist = join(directory, 'dist');
  const bin = join(directory, 'bin');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  mkdirSync(join(dist, 'web-hosted'), { recursive: true });
  mkdirSync(bin);
  writeFileSync(join(dist, 'index.html'), '<html>signed</html>');
  writeFileSync(join(dist, 'bundle-manifest.json'), '{"bundleBuild":123}');
  writeFileSync(join(dist, 'app.js.map'), 'source map');
  writeFileSync(join(dist, 'assets/cache_wasm_bg.wasm.br'), 'brotli sidecar');
  writeFileSync(join(dist, 'web-hosted/video.mp4'), 'hosted video');
  writeFileSync(join(dist, 'app-archive.zip'), 'stale archive');
  writeFileSync(join(dist, 'app-archive.zip.sig'), 'stale signature');

  const executable = (name: string, body: string) =>
    writeFileSync(
      join(bin, name),
      `#!/usr/bin/env bash\nset -euo pipefail\n${body}\n`,
      { mode: 0o755 }
    );
  executable(
    'curl',
    `printf '%s' '{"TAURI_SIGNING_PRIVATE_KEY":"test private key","TAURI_SIGNING_PRIVATE_KEY_PASSWORD":""}'`
  );
  const signature = Buffer.from('detached signature').toString('base64');
  executable(
    'nix',
    `case "$*" in
  *'cargo-tauri signer sign'*) archive="\${!#}"; printf '%s' "$TEST_SIGNATURE" > "$archive.sig" ;;
  *'minisign -Vm'*) printf '%s\\n' verified > "$TEST_VERIFICATIONS" ;;
  *) exit 1 ;;
esac`
  );

  const script = resolve(
    dirname(fileURLToPath(import.meta.url)),
    'sign-bundle-archive.sh'
  );
  const result = spawnSync('bash', [script, dist], {
    encoding: 'utf8',
    env: {
      ...process.env,
      BASH_ENV: undefined,
      ENV: undefined,
      PATH: `${bin}:${process.env.PATH}`,
      DOPPLER_TOKEN: 'test-only',
      TEST_SIGNATURE: signature,
      TEST_VERIFICATIONS: join(directory, 'verified'),
    },
  });
  expect(result.status, result.stderr).toBe(0);
  const metadata = JSON.parse(
    readFileSync(join(dist, 'app-archive.zip.sig'), 'utf8')
  );
  const signingKeys = JSON.parse(
    readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../tauri/bundle-signing-keys.json'),
      'utf8'
    )
  );
  expect(metadata).toEqual({
    keyId: signingKeys.activeKeyId,
    signature,
  });
  expect(readFileSync(join(directory, 'verified'), 'utf8')).toBe('verified\n');

  const archiveEntries = spawnSync(
    'unzip',
    ['-Z1', join(dist, 'app-archive.zip')],
    { encoding: 'utf8' }
  );
  expect(archiveEntries.status, archiveEntries.stderr).toBe(0);
  expect(archiveEntries.stdout.trim().split('\n').sort()).toEqual([
    'assets/',
    'bundle-manifest.json',
    'index.html',
  ]);
});
