/**
 * Write `release/`, the tree npm publishes: the build in `dist/` under the
 * names in `release-names.ts`, with a manifest holding only what a consumer
 * needs. Run after `build:js` and `build:types`.
 */
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Glob } from 'bun';
import {
  toReleaseNames,
  withFileImports,
  withoutClassAlias,
} from './release-names';

const sdk = resolve(import.meta.dir, '..');
const release = join(sdk, 'release');
const ENTRY = /^dist\/src\/macro\.(?:js|d\.ts)$/;

await rm(release, { recursive: true, force: true });

const files = [
  ...new Glob('dist/**/*.{js,d.ts}').scanSync(sdk),
  'README.md',
  'CALLS.md',
].filter((file) => !file.endsWith('.test.d.ts'));

if (files.filter((file) => ENTRY.test(file)).length !== 2) {
  throw new Error('dist/ has no built entry; run `bun run build`');
}

const built = new Set(files);
const written = new Set<string>();
for (const file of files) {
  const source = await Bun.file(join(sdk, file)).text();
  const entry = ENTRY.test(file) ? withoutClassAlias(file, source) : source;
  const text = file.endsWith('.d.ts')
    ? withFileImports(file, entry, (path) => built.has(path))
    : entry;
  const target = toReleaseNames(file);
  if (written.has(target)) throw new Error(`Two files become ${target}`);
  written.add(target);
  await mkdir(dirname(join(release, target)), { recursive: true });
  await Bun.write(join(release, target), toReleaseNames(text));
}

const {
  scripts: _scripts,
  devDependencies: _devDependencies,
  ...manifest
} = JSON.parse(
  toReleaseNames(await Bun.file(join(sdk, 'package.json')).text()),
);
await Bun.write(
  join(release, 'package.json'),
  `${JSON.stringify(manifest, null, 2)}\n`,
);
await copyFile(
  resolve(sdk, '..', '..', 'LICENSE.txt'),
  join(release, 'LICENSE.txt'),
);
