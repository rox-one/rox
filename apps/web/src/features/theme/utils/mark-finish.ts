import { type Finish, finishes, night } from '@core/identity/finish';
import Color from 'colorjs.io';
import type { ThemeColorMode } from '../types/themeTypes';
import { convertOklchTo, type OklchColor } from './colorUtil';

type Tone = Pick<OklchColor, 'l' | 'c' | 'h'>;

/** Hue range in which a light theme's accent counts as Rox blue. */
const BRAND_HUES = [225, 265];

/** Accents this close to the website's green would hide it. */
const NEAR = 40;

/** The Clear tile on a white page. */
const tinted: Finish = {
  ...finishes.clear,
  sky: '#F4FAFF',
  base: '#E5F3FD',
  glow: 0.3,
};

const hex = (l: number, c: number, h: number) => convertOklchTo(l, c, h, 'hex');

/** Moves the letter's lightness away from the tile until it reads. */
function readable(ink: Tone, tile: string, ratio: number, step: number) {
  let { l } = ink;
  let color = hex(l, ink.c, ink.h);
  while (
    new Color(color).contrast(tile, 'WCAG21') < ratio &&
    l + step >= 0 &&
    l + step <= 1
  ) {
    l += step;
    color = hex(l, ink.c, ink.h);
  }
  return color;
}

/**
 * The colors of a theme's letters. A blue or gray accent keeps the website's.
 * Any other accent colors the letters in place of blue, and the shapes between
 * them stay green, or turn blue where the accent is green itself. The way to
 * ink only leads away from the tile, so every mix reads if both ends do.
 */
function tonesOf(accent: Tone, brand: Finish, tile: string, step: number) {
  const [blue, green, ink] = (brand.tones ?? []).map((tone) => {
    const [l, c, h] = new Color(tone).to('oklch').coords;
    return { l, c, h, tone };
  });
  const paint = ({ l, c, h, tone }: Tone & { tone?: string }) =>
    tone && new Color(tone).contrast(tile, 'WCAG21') >= 3.1
      ? tone
      : readable({ l, c, h }, tile, 3.1, step);
  const own =
    accent.c < 0.05 || (accent.h >= BRAND_HUES[0] && accent.h <= BRAND_HUES[1]);
  if (own) return [paint(blue), paint(green), ink.tone];
  const letter = { l: blue.l, c: blue.c, h: accent.h };
  const shape = Math.abs(accent.h - green.h) < NEAR ? blue : green;
  return [paint(letter), paint(shape), ink.tone];
}

/**
 * The mark's colors in a theme: its accent draws the letter, on white glass in
 * a light theme and on dark glass lifted off the page in a dark one. On a white
 * page the light tile is tinted, or its edge would vanish. Light themes with a
 * blue accent keep the approved letter color exactly.
 */
export function markFinishOf(
  colors: { accent: Tone; 'surface-0': Tone },
  mode: ThemeColorMode
): Finish {
  const { accent, 'surface-0': surface } = colors;
  if (mode === 'light') {
    const whitePage = surface.l > 0.93 && surface.c < 0.012;
    if (
      accent.c >= 0.05 &&
      accent.h >= BRAND_HUES[0] &&
      accent.h <= BRAND_HUES[1]
    )
      return whitePage ? tinted : finishes.clear;
    const base = hex(
      whitePage ? 0.945 : 0.963,
      Math.min(accent.c * 0.18, 0.022),
      accent.h
    );
    const ink = { ...accent, l: Math.min(accent.l, 0.62) };
    return {
      sky: whitePage
        ? hex(0.98, Math.min(accent.c * 0.1, 0.01), accent.h)
        : '#FFFFFF',
      base,
      ink: readable(ink, base, 3.1, -0.01),
      tones: tonesOf(accent, finishes.clear, base, -0.01),
      opacity: 0.97,
      glow: whitePage ? 0.3 : undefined,
    };
  }
  const lift = Math.min(0.42, Math.max(0.3, surface.l + 0.12));
  const chroma = Math.min(accent.c * 0.24, 0.045);
  const sky = hex(lift, chroma, accent.h);
  const ink = { l: Math.max(accent.l, 0.8), c: accent.c * 0.8, h: accent.h };
  return {
    sky,
    base: hex(lift - 0.06, chroma, accent.h),
    ink: readable(ink, sky, 4.5, 0.01),
    tones: tonesOf(accent, night, sky, 0.01),
    opacity: 0.97,
    glow: 0.1,
    error: '#F597A9',
    approval: '#E0A6D5',
  };
}
