import { setInterfaceLanguage, t } from '@app/lib/i18n';
import { simulate, step } from '@rox-one/machine';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  assignKeyTips,
  type KeyTipEvent,
  type KeyTipState,
  keyTipKey,
  keyTipsDef,
  matchKeyTip,
  preferredKeyTip,
} from './keytips';

beforeAll(() => setInterfaceLanguage('en'));

/** No KeyTip may start another, or typing it would stop short. */
function prefixFree(tips: string[]) {
  return tips.every((a, i) =>
    tips.every((b, j) => i === j || !b.startsWith(a))
  );
}

describe('assigning KeyTips', () => {
  it("keeps PowerPoint's letters for common commands", () => {
    const tips = assignKeyTips(['Paste', 'Bold', 'Italic', 'Font size']);
    expect(tips).toEqual(['V', '1', '2', 'FS']);
  });
  it('gives the rest their first letter, or two when it is shared', () => {
    const tips = assignKeyTips(['Paste', 'Gradient', 'Glow', 'Outline']);
    expect(tips[0]).toBe('V');
    expect(tips[3]).toBe('O');
    expect(tips[1]).toHaveLength(2);
    expect(tips[2]).toHaveLength(2);
    expect(tips[1][0]).toBe('G');
    expect(prefixFree(tips)).toBe(true);
  });
  it('never lets a letter start a two-letter KeyTip', () => {
    // "Font size" keeps FS, so the other F names cannot take F alone.
    const tips = assignKeyTips(['Font size', 'Fill', 'Format']);
    expect(tips[0]).toBe('FS');
    expect(tips.every(Boolean)).toBe(true);
    expect(prefixFree(tips)).toBe(true);
  });
  it('stays unique over a long row of look-alike names', () => {
    const labels = Array.from({ length: 60 }, (_, i) => `Shape ${i}`);
    const tips = assignKeyTips(labels, () => undefined);
    expect(new Set(tips).size).toBe(labels.length);
    expect(tips.every(Boolean)).toBe(true);
    expect(prefixFree(tips)).toBe(true);
  });
  it('matches typed letters to one KeyTip, a start of several, or none', () => {
    const tips = ['FS', 'FF', 'V'];
    expect(matchKeyTip(tips, 'V')).toEqual({ kind: 'exact', index: 2 });
    expect(matchKeyTip(tips, 'F')).toEqual({ kind: 'partial' });
    expect(matchKeyTip(tips, 'Q')).toEqual({ kind: 'none' });
  });
});

describe('KeyTips in Russian', () => {
  beforeAll(() => setInterfaceLanguage('ru'));
  afterAll(() => setInterfaceLanguage('en'));
  it("keeps PowerPoint's letters for common commands", () => {
    expect(preferredKeyTip(t('presentationEditor.paste'))).toBe('V');
    expect(preferredKeyTip(t('presentationEditor.bold'))).toBe('1');
  });
  it('gives the rest Latin letters', () => {
    const tips = assignKeyTips(['Градиент', 'Щит', 'Эскиз'], () => undefined);
    expect(tips).toEqual(['G', 'S', 'E']);
  });
  it('takes a letter by its key where the layout has no Latin ones', () => {
    expect(keyTipKey({ key: 'м', code: 'KeyV' })).toBe('V');
    expect(keyTipKey({ key: 'v', code: 'KeyV' })).toBe('V');
    // A French keyboard types "a" on the key a US one calls Q.
    expect(keyTipKey({ key: 'a', code: 'KeyQ' })).toBe('A');
    expect(keyTipKey({ key: '1', code: 'Digit1' })).toBe('1');
  });
});

describe('KeyTip levels', () => {
  const levels = (events: KeyTipEvent[]) =>
    simulate(keyTipsDef, { t: 'off' }, events).steps.map((s) =>
      s.result === 'ignored' ? 'ignored' : s.result.state.t
    );
  it('Alt shows the tabs; a tab opens its commands, a command its menu', () => {
    expect(
      levels([
        { t: 'toggle' },
        { t: 'opened', level: 'commands' },
        { t: 'opened', level: 'menu' },
      ])
    ).toEqual(['tabs', 'commands', 'menu']);
  });
  it('a submenu is a new menu state, so its KeyTips are measured again', () => {
    const menu: KeyTipState = { t: 'menu', depth: 0 };
    expect(
      step(keyTipsDef, menu, { t: 'opened', level: 'menu' })?.state
    ).toEqual({ t: 'menu', depth: 1 });
  });
  it('Escape goes up a level at a time, to off', () => {
    expect(
      levels([
        { t: 'toggle' },
        { t: 'opened', level: 'commands' },
        { t: 'opened', level: 'menu' },
        { t: 'back' },
        { t: 'back' },
        { t: 'back' },
      ])
    ).toEqual(['tabs', 'commands', 'menu', 'commands', 'tabs', 'off']);
  });
  it('nothing but Alt or F10 starts them', () => {
    expect(
      step(keyTipsDef, { t: 'off' }, { t: 'opened', level: 'commands' })
    ).toBeUndefined();
    expect(step(keyTipsDef, { t: 'off' }, { t: 'back' })).toBeUndefined();
  });
});
