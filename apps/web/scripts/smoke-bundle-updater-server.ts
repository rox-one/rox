import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';

/*
 * Manual smoke server for the native OTA bundle updater.
 *
 * Intended use:
 * 1. Build the embedded app baseline with a deterministic bundle build, e.g.
 *      BUNDLE_BUILD_NUMBER=100 MIN_NATIVE_BUILD=0 bun run build
 * 2. Start this server from apps/web:
 *      just bundle-smoke-server older --host 0.0.0.0 --port 3001
 * 3. Build/run the native app with:
 *      ROX_BUNDLE_UPDATE_BASE_URL=http://<MAC-LAN-IP>:3001
 *      BUNDLE_BUILD_NUMBER=100
 *      MIN_NATIVE_BUILD=0
 *    If testing on a physical iPhone with a plain HTTP LAN URL, iOS ATS may
 *    block the request unless you temporarily allow local networking in the
 *    app's Info.plist. Do not commit that ATS override; remove it after smoke
 *    testing or use an HTTPS tunnel instead.
 * 4. Switch scenarios while the app is running:
 *      curl http://<MAC-LAN-IP>:3001/__scenario/update-101
 *      curl http://<MAC-LAN-IP>:3001/__scenario/revoke-101
 *      curl http://<MAC-LAN-IP>:3001/__scenario/incompatible-102
 *
 * This script creates fixture archives under .bundle-smoke/ from the current
 * dist output. Commit this script and the just recipe, but do not
 * commit generated .bundle-smoke artifacts or local IP/build-setting values.
 */

type Scenario =
  | 'older'
  | 'no-update'
  | 'update-101'
  | 'revoke-101'
  | 'incompatible-102';

type BundleArtifact = {
  build: number;
  minNativeBuild: number;
  zipPath: string;
  fileName: string;
  checksum: string;
  signatureKeyId: string;
  signature: string;
};

const scenarios = new Set<Scenario>([
  'older',
  'no-update',
  'update-101',
  'revoke-101',
  'incompatible-102',
]);

const appRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const repoRoot = resolve(appRoot, '../..');
const distDir = join(appRoot, 'packages', 'app', 'dist');
const packageJsonPath = join(appRoot, 'packages', 'app', 'package.json');
const workDir = join(appRoot, '.bundle-smoke');
const artifactsDir = join(workDir, 'artifacts');

function parseArgs() {
  const args = process.argv.slice(2);
  let host = '0.0.0.0';
  let port = 3001;
  let scenario: Scenario = 'older';
  let prepareOnly = false;
  let help = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--prepare-only') {
      prepareOnly = true;
    } else if (arg === '--host') {
      host = args[++i] ?? host;
    } else if (arg === '--port') {
      port = Number(args[++i] ?? port);
    } else if (arg === '--scenario') {
      scenario = parseScenario(args[++i]);
    } else if (!arg.startsWith('-')) {
      scenario = parseScenario(arg);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`--port must be a positive integer, got ${port}`);
  }

  return { host, port, scenario, prepareOnly, help };
}

function parseScenario(value: string | undefined): Scenario {
  if (value != null && scenarios.has(value as Scenario)) return value as Scenario;
  throw new Error(
    `Scenario must be one of: ${[...scenarios].join(', ')}. Got ${JSON.stringify(value)}`
  );
}

function printHelp() {
  console.log(`Usage:
  bun scripts/smoke-bundle-updater-server.ts [scenario] [--host 0.0.0.0] [--port 3001]

Scenarios:
  older             Advertise bundleBuild 90. A baseline 100 app should get 204.
  no-update         Always return 204.
  update-101        Advertise bundleBuild 101.
  revoke-101        Return action: "clear" when current_bundle_build is 101.
  incompatible-102  Return native_update_required for bundleBuild 102 with minNativeBuild 999999.

Runtime controls:
  GET /__scenario
  POST /__scenario/<scenario>
  GET /__scenario/<scenario>

Native build example:
  # Temporarily add the corresponding test public key to bundle-signing-keys.json
  # before building the debug app; do not commit it or use the release key.
  export BUNDLE_SMOKE_SIGNATURE_KEY_ID=local-smoke
  export TAURI_SIGNING_PRIVATE_KEY_PATH=/path/to/local-smoke.key
  ROX_BUNDLE_UPDATE_BASE_URL=http://<LAN-IP>:3001 \\
  BUNDLE_BUILD_NUMBER=100 MIN_NATIVE_BUILD=0 just ios-build
`);
}

function appVersion(): string {
  return JSON.parse(readFileSync(packageJsonPath, 'utf8')).version;
}

function assertDistExists() {
  if (!existsSync(join(distDir, 'index.html'))) {
    throw new Error(
      `Missing ${join(distDir, 'index.html')}. Build the app first, for example:\n` +
        `  BUNDLE_BUILD_NUMBER=100 MIN_NATIVE_BUILD=0 just ios-build`
    );
  }
}

function writeManifest(bundleDir: string, build: number, minNativeBuild: number) {
  writeFileSync(
    join(bundleDir, 'bundle-manifest.json'),
    `${JSON.stringify(
      {
        schemaVersion: 4,
        bundleBuild: build,
        minNativeBuild,
        minNativeBuilds: { android: minNativeBuild, ios: minNativeBuild },
        gitSha: 'smoke',
        appVersion: appVersion(),
      },
      null,
      2
    )}\n`
  );
}

function zipDir(sourceDir: string, zipPath: string) {
  rmSync(zipPath, { force: true });
  const result = spawnSync('zip', ['-qr', zipPath, '.'], {
    cwd: sourceDir,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    throw new Error(`zip failed for ${sourceDir}`);
  }
}

function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function signArchive(zipPath: string) {
  const signatureKeyId = process.env.BUNDLE_SMOKE_SIGNATURE_KEY_ID?.trim();
  if (!signatureKeyId) {
    throw new Error(
      'BUNDLE_SMOKE_SIGNATURE_KEY_ID must name a test key embedded in this debug native build'
    );
  }
  if (!process.env.TAURI_SIGNING_PRIVATE_KEY_PATH) {
    throw new Error(
      'TAURI_SIGNING_PRIVATE_KEY_PATH must point to the matching local test key'
    );
  }
  const result = spawnSync(
    'nix',
    [
      'shell',
      '--inputs-from',
      repoRoot,
      'nixpkgs#cargo-tauri',
      '--command',
      'cargo-tauri',
      'signer',
      'sign',
      zipPath,
    ],
    { cwd: repoRoot, stdio: 'inherit' }
  );
  if (result.status !== 0) throw new Error(`signing failed for ${zipPath}`);
  const signature = readFileSync(`${zipPath}.sig`, 'utf8').trim();
  if (!signature) throw new Error(`signing produced no signature for ${zipPath}`);
  return { signatureKeyId, signature };
}

function buildArtifact(build: number, minNativeBuild: number): BundleArtifact {
  const bundleDir = join(workDir, `bundle-${build}`);
  const fileName = `bundle-${build}.zip`;
  const zipPath = join(artifactsDir, fileName);

  rmSync(bundleDir, { recursive: true, force: true });
  cpSync(distDir, bundleDir, { recursive: true });
  writeManifest(bundleDir, build, minNativeBuild);
  zipDir(bundleDir, zipPath);
  const signed = signArchive(zipPath);

  return {
    build,
    minNativeBuild,
    zipPath,
    fileName,
    checksum: sha256(zipPath),
    ...signed,
  };
}

function prepareArtifacts() {
  assertDistExists();
  rmSync(artifactsDir, { recursive: true, force: true });
  mkdirSync(artifactsDir, { recursive: true });
  const artifacts = new Map<number, BundleArtifact>();
  for (const [build, minNativeBuild] of [
    [90, 0],
    [101, 0],
    [102, 999999],
  ] as const) {
    const artifact = buildArtifact(build, minNativeBuild);
    artifacts.set(build, artifact);
    console.log(
      `[bundle-smoke] prepared ${artifact.fileName} checksum=${artifact.checksum}`
    );
  }
  return artifacts;
}

function localUrls(port: number): string[] {
  const urls = [`http://localhost:${port}`];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        urls.push(`http://${entry.address}:${port}`);
      }
    }
  }
  return urls;
}

function updateResponse(artifact: BundleArtifact, origin: string) {
  return Response.json({
    action: 'update',
    bundleBuild: artifact.build,
    minNativeBuild: artifact.minNativeBuild,
    notes: null,
    url: `${origin}/artifacts/${artifact.fileName}`,
    checksum: artifact.checksum,
    signatureKeyId: artifact.signatureKeyId,
    signature: artifact.signature,
  });
}

function nativeUpdateRequiredResponse(artifact: BundleArtifact) {
  return Response.json({
    action: 'native_update_required',
    bundleBuild: artifact.build,
    minNativeBuild: artifact.minNativeBuild,
  });
}

function noContent() {
  return new Response(null, { status: 204 });
}

function notFound() {
  return new Response('not found\n', { status: 404 });
}

function badRequest(message: string) {
  return new Response(`${message}\n`, { status: 400 });
}

function parseQueryBuildNumber(url: URL, name: string): number | null {
  const rawValue = url.searchParams.get(name);
  if (rawValue == null || rawValue.trim() === '') return null;

  const value = Number(rawValue);
  return Number.isFinite(value) && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

const { host, port, scenario: initialScenario, prepareOnly, help } = parseArgs();
if (help) {
  printHelp();
  process.exit(0);
}

const artifacts = prepareArtifacts();
if (prepareOnly) process.exit(0);

let scenario = initialScenario;

const server = Bun.serve({
  hostname: host,
  port,
  fetch(req) {
    const url = new URL(req.url);

    if (url.pathname === '/__scenario') {
      return Response.json({ scenario, scenarios: [...scenarios] });
    }

    if (url.pathname.startsWith('/__scenario/')) {
      scenario = parseScenario(url.pathname.split('/').at(-1));
      console.log(`[bundle-smoke] scenario=${scenario}`);
      return Response.json({ scenario });
    }

    if (url.pathname.startsWith('/artifacts/')) {
      const fileName = url.pathname.split('/').at(-1);
      const artifact = [...artifacts.values()].find((a) => a.fileName === fileName);
      if (!artifact) return notFound();
      return new Response(Bun.file(artifact.zipPath), {
        headers: { 'content-type': 'application/zip' },
      });
    }

    const match = url.pathname.match(/^\/update\/bundle\/([^/]+)\/([^/]+)$/);
    if (!match) return notFound();

    const [, target, arch] = match;
    const currentBundleBuild = parseQueryBuildNumber(url, 'current_bundle_build');
    const nativeBuild = parseQueryBuildNumber(url, 'native_build');
    const manifestSchema = parseQueryBuildNumber(url, 'manifest_schema');
    if (
      currentBundleBuild == null ||
      nativeBuild == null ||
      manifestSchema == null
    ) {
      return badRequest(
        'current_bundle_build, native_build, and manifest_schema must be non-negative integers'
      );
    }
    console.log(
      `[bundle-smoke] ${target}/${arch} current=${currentBundleBuild} native=${nativeBuild} scenario=${scenario}`
    );

    if (scenario === 'no-update') return noContent();
    if (manifestSchema < 4) return noContent();
    if (scenario === 'revoke-101') {
      if (currentBundleBuild === 101) {
        return Response.json({ action: 'clear', reason: 'bundle_revoked' });
      }
      return noContent();
    }

    const artifact =
      scenario === 'older'
        ? artifacts.get(90)
        : scenario === 'update-101'
          ? artifacts.get(101)
          : artifacts.get(102);

    if (!artifact) return noContent();
    if (artifact.build <= currentBundleBuild) return noContent();
    if (artifact.minNativeBuild > nativeBuild) {
      return nativeUpdateRequiredResponse(artifact);
    }
    return updateResponse(artifact, url.origin);
  },
});

console.log(`[bundle-smoke] scenario=${scenario}`);
console.log(`[bundle-smoke] listening on ${server.hostname}:${server.port}`);
for (const url of localUrls(server.port)) {
  console.log(`[bundle-smoke] ${url}`);
}
