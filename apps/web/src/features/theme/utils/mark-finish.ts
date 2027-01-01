import { type Finish, finishes, night } from '@core/identity/finish';
import type { Parts } from '@core/identity/signature';
import Color from 'colorjs.io';
import type { ThemeColorMode } from '../types/themeTypes';
import { convertOklchTo, type OklchColor } from './colorUtil';

type Tone = Pick<OklchColor, 'l' | 'c' | 'h'>;

/** Hue range in which a light theme's accent counts as Rox blue. */
const BRAND_HUES = [225, 265];

/** The Clear tile on a white page. */
const tinted: Finish = {
  ...finishes.clear,
  sky: '#F4FAFF',
  base: '#E5F3FD',
  glow: 0.3,
};

const hex = (l: number, c: number, h: number) => convertOklchTo(l, c, h, 'hex');

/** Moves the color's lightness away from the tile until it reads. */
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
 * The colors of the mark in a theme. A blue or gray accent keeps the
 * website's. Any other accent gives the stem and the bowl its hue, and the stem
 * stays the one that stands out more. The leg is violet in every theme.
 */
function tonesOf(
  accent: Tone,
  [stem, bowl, leg]: Parts,
  tile: string,
  step: number
): Parts {
  const brand =
    accent.c < 0.05 || (accent.h >= BRAND_HUES[0] && accent.h <= BRAND_HUES[1]);
  const paint = (tone: string, own = brand) => {
    const [l, c, h] = new Color(tone).to('oklch').coords;
    if (own && new Color(tone).contrast(tile, 'WCAG21') >= 3.1) return tone;
    return readable({ l, c, h: own ? h : accent.h }, tile, 3.1, step);
  };
  return [paint(stem), paint(bowl), paint(leg, true)];
}

/**
 * The mark's colors in a theme: its accent colors it, on white glass in
 * a light theme and on dark glass lifted off the page in a dark one. On a white
 * page the light tile is tinted, or its edge would vanish. Light themes with a
 * blue accent keep the approved colors exactly.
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
      tones: tonesOf(accent, finishes.clear.tones, base, -0.01),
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
    tones: tonesOf(accent, night.tones, sky, 0.01),
    opacity: 0.97,
    glow: 0.1,
    error: '#F597A9',
    approval: '#E0A6D5',
  };
}
