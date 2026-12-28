import { type Finish, finishes, night } from '@core/identity/finish';
import { signature } from '@core/identity/signature';
import { toneHex } from '@core/identity/tone';
import Color from 'colorjs.io';
import type { ThemeColorMode } from '../types/themeTypes';
import { convertOklchTo, type OklchColor } from './colorUtil';

type Tone = Pick<OklchColor, 'l' | 'c' | 'h'>;

/** Hue range in which a light theme's accent counts as Rox blue. */
const BRAND_HUES = [225, 265];

/** Where the way from one letter color to the next is checked. */
const MIXES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];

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
 * The four letter colors of a theme. A blue or gray accent keeps the website's.
 * Any other accent takes the place of blue and the rest keep their distance
 * from it around the hue circle, so the letters stay four different colors.
 */
function tonesOf(accent: Tone, brand: Finish, tile: string, step: number) {
  const contrast = (color: string) => new Color(color).contrast(tile, 'WCAG21');
  const own =
    accent.c < 0.05 || (accent.h >= BRAND_HUES[0] && accent.h <= BRAND_HUES[1]);
  const site = (brand.tones ?? []).map((tone) => {
    const [l, c, h] = new Color(tone).to('oklch').coords;
    return { tone, l, c, h };
  });
  const tones = site.map(({ tone, l, c, h }) => {
    if (own && contrast(tone) >= 3.1) return tone;
    const hue = own ? h : (h - site[0].h + accent.h + 360) % 360;
    return readable({ l, c, h: hue }, tile, 3.1, step);
  });
  // A mix of two readable colors can be closer to the tile than both.
  const weak = (from: number, to: number) =>
    MIXES.some((mix) => contrast(toneHex(tones, { from, to, mix })) < 3.05);
  for (const [i, { tone: from }] of signature.entries()) {
    const to = signature[(i + 1) % signature.length].tone;
    for (let n = 0; n < 30 && weak(from, to); n++)
      for (const k of [from, to]) {
        const [l, c, h] = new Color(tones[k]).to('oklch').coords;
        tones[k] = hex(Math.min(1, Math.max(0, l + step)), c, h);
      }
  }
  return tones;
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
