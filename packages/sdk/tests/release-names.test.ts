import { describe, expect, test } from 'bun:test';
import { toReleaseNames, withoutClassAlias } from '../scripts/release-names';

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
});
