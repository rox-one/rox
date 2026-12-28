import { describe, expect, it } from 'vitest';
import { parseCss, splitSelectors, stillSelector, usedCss } from './pageCss';

describe('splitSelectors', () => {
  it('splits only at top-level commas', () => {
    expect(splitSelectors('a, .b:is(c, d) > [title="x,y"], e')).toEqual([
      'a',
      '.b:is(c, d) > [title="x,y"]',
      'e',
    ]);
  });
});

describe('stillSelector', () => {
  it('drops pseudo-elements and leaves out interaction', () => {
    expect(stillSelector('.a::before')).toBe('.a');
    expect(stillSelector('.a > ::after')).toBe('.a > *');
    expect(stillSelector('.a:hover .b')).toBeNull();
    expect(stillSelector('.a:not(:hover)')).toBe('.a');
    expect(stillSelector('.a:is(:hover, [aria-pressed="true"]) b')).toBe(
      '.a:is([aria-pressed="true"]) b'
    );
    expect(stillSelector('.a:is(:hover, :focus)')).toBeNull();
  });
});

describe('usedCss', () => {
  const css = [
    '@layer base,theme;',
    '@property --turn{syntax:"<angle>";inherits:false;initial-value:0deg}',
    '@property --other{syntax:"*";inherits:false}',
    '@media (min-width:1px){.a{content:"}";rotate:var(--turn)}.b{top:0}}',
    '@media print{.a{display:none}}',
    '.a:hover{top:1px}',
    '.a,.c{animation:rise 1s}',
    '@keyframes rise{from{top:0}}',
    '@keyframes fall{to{top:0}}',
  ].join('');

  it('keeps matching rules in order with what they name', () => {
    expect(usedCss(parseCss(css), new Set(['.a']))).toBe(
      [
        '@layer base,theme;',
        '@property --turn{syntax:"<angle>";inherits:false;initial-value:0deg}',
        '@media (min-width:1px){.a{content:"}";rotate:var(--turn)}}',
        '.a,.c{animation:rise 1s}',
        '@keyframes rise{from{top:0}}',
      ].join('')
    );
  });
});
