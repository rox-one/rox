import { formatOklch, getOklch } from '@theme/utils/colorUtil';
import Color from 'colorjs.io';
import { expect, it } from 'vitest';
import { themeColorOf, WORKSPACE_ACCENTS } from './workspace-accent';

it.each(WORKSPACE_ACCENTS)(
  'gives $name a theme color that carries white text',
  ({ color }) => {
    const white = new Color('white');
    expect(
      new Color(themeColorOf(color)).contrast(white, 'WCAG21')
    ).toBeGreaterThanOrEqual(4.5);
  }
);

it.each(WORKSPACE_ACCENTS.filter(({ name }) => name !== 'Pearl'))(
  'keeps the hue of $name recognizable in its theme color',
  ({ color }) => {
    const turn = Math.abs(getOklch(themeColorOf(color)).h - getOklch(color).h);
    expect(Math.min(turn, 360 - turn)).toBeLessThan(45);
  }
);

it('passes on a color that is no swatch', () => {
  expect(themeColorOf('#123456')).toBe('#123456');
});

it('reads a white page, whose chroma is a rounding error and not zero', () => {
  const page = formatOklch(getOklch('#ffffff'));
  expect(getOklch(readableAccent('#7abde5', page)).l).toBeLessThan(
    getOklch('#7abde5').l
  );
});
