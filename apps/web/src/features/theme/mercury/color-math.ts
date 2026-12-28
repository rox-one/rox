import Color from 'colorjs.io';

export const WHITE = new Color('#ffffff');
export const BLACK = new Color('#000000');

const LIGHTNESS_STEP = 0.01;
/** Above this luminance black reads better than white, below it white does. */
const MIDDLE_LUMINANCE = 0.179;

const toSrgb = (color: Color): Color =>
  color.toGamut({ space: 'srgb' }).to('srgb');

export const toHex = (color: Color): string =>
  toSrgb(color).toString({ format: 'hex', collapse: false });

/** Chroma below which a color is a plain gray, without a hue of its own. */
const GRAY_CHROMA = 0.0005;

const round = (value: number): number => Number(value.toFixed(5));

/**
 * The color as a theme token. Chromium loses the hue of a pale hex color in
 * `color-mix(in oklch, …)`, which the app mixes its hover and control colors
 * with: a cool gray would come out pink.
 */
export function toToken(color: Color): string {
  const { l, c, h } = lch(toSrgb(color));
  return c < GRAY_CHROMA
    ? toHex(color)
    : `oklch(${round(l)} ${round(c)} ${round(h)})`;
}

export const contrast = (first: Color, second: Color): number =>
  toSrgb(first).contrast(toSrgb(second), 'WCAG21');

const byLuminance = (colors: Color[]): Color[] =>
  colors.sort((a, b) => toSrgb(a).luminance - toSrgb(b).luminance);

export const darkest = (...colors: Color[]): Color => byLuminance(colors)[0];

export const lightest = (...colors: Color[]): Color =>
  byLuminance(colors)[colors.length - 1];

/** Lightness, chroma, and hue; a gray has the hue 0 instead of none. */
export function lch(color: Color): { l: number; c: number; h: number } {
  const [l, c, h] = color.to('oklch').coords;
  return { l, c, h: Number.isNaN(h) ? 0 : h };
}

export const fromLch = ({ l, c, h }: { l: number; c: number; h: number }) =>
  new Color('oklch', [l, c, h]);

function interpolate(
  from: Color,
  to: Color,
  amount: number,
  space: 'oklab' | 'srgb'
): Color {
  const end = to.to(space).coords;
  const [a, b, c] = from
    .to(space)
    .coords.map((start, index) => start + (end[index] - start) * amount);
  return new Color(space, [a, b, c]);
}

/** `amount` of `tint` in `base`, like `color-mix(in oklab, …)`. */
export const mix = (base: Color, tint: Color, amount: number): Color =>
  interpolate(base, tint, amount, 'oklab');

/** The opaque color a screen shows for `color` at `alpha` over `background`. */
export const over = (color: Color, alpha: number, background: Color): Color =>
  interpolate(toSrgb(background), toSrgb(color), alpha, 'srgb');

/**
 * The color itself, or the nearest darker one on a light background and lighter
 * one on a dark background, that reaches `ratio`. The background may depend on
 * the color, as a row tinted with the accent does.
 */
export function readable(
  color: Color,
  backgroundOf: (candidate: Color) => Color,
  ratio: number
): Color {
  const step =
    toSrgb(backgroundOf(color)).luminance > MIDDLE_LUMINANCE
      ? -LIGHTNESS_STEP
      : LIGHTNESS_STEP;
  const { l, c, h } = lch(color);
  let result = color;
  for (
    let lightness = l + step;
    contrast(result, backgroundOf(result)) < ratio &&
    lightness > 0 &&
    lightness < 1;
    lightness += step
  ) {
    result = fromLch({ l: lightness, c, h });
  }
  return result;
}
