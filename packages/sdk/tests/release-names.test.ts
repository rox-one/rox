import { describe, expect, test } from 'bun:test';
import {
  toReleaseNames,
  withFileImports,
  withoutClassAlias,
} from '../scripts/release-names';

describe('names in the published package', () => {
  test.each([
    ['new Macro({ token })', 'new Rox({ token })'],
    ["import '../../macro';", "import '../../rox';"],
    ['await macro.tasks.byId(id)', 'await rox.tasks.byId(id)'],
    ['nonMacroUserName(id)', 'nonRoxUserName(id)'],
    ['Macro-managed blocking', 'Rox-managed blocking'],
    ['a computer running macrod.', 'a computer running roxd.'],
  ])('%s becomes %s', (source, published) => {
    expect(toReleaseNames(source)).toBe(published);
  });

  test.each([
    `headers.set('x-macro-user-api-key', key)`,
    `'X-Macro-Agent-Session-Id': string`,
    'headers.get("x-macro-" + name)',
    `id.startsWith('macro|')`,
    `kind: 'macro'`,
    `'cursor' | 'macrod'`,
    'alreadyInMacro?: number',
    'MACRO-<id>',
  ])('keeps the API value in %s', (source) => {
    expect(toReleaseNames(source)).toBe(source);
  });

  test('example programs take the client, routine steps rename their field', () => {
    expect(toReleaseNames('main({macro}: CodeContext) { macro.me')).toBe(
      'main(rox: Rox) { rox.me',
    );
    expect(toReleaseNames('main({ macro, run }) { macro.me')).toBe(
      'main({ macro: rox, run }) { rox.me',
    );
  });

  test('a changed entry fails the build instead of publishing two names', () => {
    expect(() => withoutClassAlias('dist/src/macro.js', 'var X;')).toThrow(
      'expected one',
    );
  });

  test('declaration imports name the file they mean', () => {
    const files = new Set([
      'dist/src/config.d.ts',
      'dist/src/utils/index.d.ts',
    ]);
    const fix = (text: string) =>
      withFileImports('dist/src/macro.d.ts', text, (path) => files.has(path));
    expect(fix(`import { A } from './config';`)).toBe(
      `import { A } from './config.js';`,
    );
    expect(fix(`type U = import("./utils").U;`)).toBe(
      `type U = import("./utils/index.js").U;`,
    );
    expect(fix(`export * from './config.js';`)).toBe(
      `export * from './config.js';`,
    );
    expect(() => fix(`import './missing';`)).toThrow('./missing');
  });
});
