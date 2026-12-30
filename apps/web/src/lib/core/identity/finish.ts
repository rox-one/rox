import { spatial } from './spatial';

/** One optical model for the component, product compiler and SVG exports. */
export const finishes = {
  clear: {
    name: 'Liquid Glass · Clear',
    sky: '#FFFFFF',
    base: '#EDF7FF',
    ink: '#4F91BC',
    // The website's own colors, unchanged: --rx-vivid, --rx-good, --rx-ink.
    tones: ['#2586dd', '#0f8050', '#0c0d0f'],
    shade: '#427FA8',
    specular: '#7AC6E9',
    rim: '#C8E5F9',
    opacity: 0.97,
  },
  frost: {
    name: 'Liquid Glass · Frost',
    sky: '#FAFCFF',
    base: '#C6DAED',
    ink: '#496581',
    // --rx-accent and --rx-task, for a darker tile.
    tones: ['#1766a8', '#0b7a4b', '#0c0d0f'],
    shade: '#354D6B',
    specular: '#9BAFC6',
    rim: '#7894AF',
    opacity: 0.91,
  },
  prism: {
    name: 'Liquid Glass · Prism',
    sky: '#E5EEFF',
    base: '#B2A7F9',
    ink: '#434D92',
    // --rx-soft-ink and the edge of the green card, for the darkest tile.
    tones: ['#14507f', '#2d5a49', '#0c0d0f'],
    shade: '#39326F',
    specular: '#82D9EE',
    rim: '#8475CB',
    opacity: 0.77,
  },
};
export type Material = keyof typeof finishes;

/** The colors one tile paints with. A material, a theme and a palette each
 * resolve to one. Live components pass CSS variables so a change can fade. */
export type Finish = {
  sky: string;
  base: string;
  ink: string;
  /** The letters R, O and X, the shapes between them, and the ink each color
   * passes through. Without them everything is in `ink`. */
  tones?: readonly string[];
  opacity: number | string;
  /** Strength of the reflection behind the letter. */
  glow?: number | string;
  /** Failed and waiting states, readable on this tile. */
  error?: string;
  approval?: string;
};
export const signalInks = { error: '#A33957', approval: '#844278' };

/** The Clear tile on a dark page. The boot screen needs it before any theme
 * code loads; the default dark theme resolves to the same colors. */
export const night = {
  sky: '#2b3848',
  base: '#1c2938',
  ink: '#8bc1ff',
  // --rx-accent, --rx-good and --rx-ink of the website's dark theme.
  tones: ['#7cc0f5', '#4cc48d', '#ffffff'],
  opacity: 0.97,
  glow: 0.1,
  error: '#F597A9',
  approval: '#E0A6D5',
} satisfies Finish;
export function isMaterial(value: unknown): value is Material {
  return typeof value === 'string' && Object.hasOwn(finishes, value);
}
export const materials = Object.keys(finishes).filter(isMaterial);
export function surface(id: string, finish: Material | Finish, small = false) {
  const p: Finish = typeof finish === 'string' ? finishes[finish] : finish;
  const rect = `width="100" height="100" rx="${spatial.radius}"`;
  if (small) return `<rect ${rect} fill="${p.sky}"/>`;
  // One silhouette owns the edge. No inset strokes or offset copies
  // of the letter. The light stays still: only the letters move.
  return `<defs>
  <linearGradient id="${id}-plate" x1="0" y1="0" x2="0" y2="1">
    <stop stop-color="${p.sky}"/><stop offset=".42" stop-color="${p.sky}"/><stop offset="1" stop-color="${p.base}"/>
  </linearGradient>
  <radialGradient id="${id}-pool" gradientUnits="userSpaceOnUse" cx="${spatial.lightX}" cy="${spatial.lightY}" r="72" data-rox-light="1">
    <stop stop-color="white" stop-opacity="${p.glow ?? '.84'}"/><stop offset="1" stop-color="white" stop-opacity="0"/>
  </radialGradient></defs>
  <rect ${rect} fill="url(#${id}-plate)" fill-opacity="${p.opacity}"/>
  <rect ${rect} fill="url(#${id}-pool)"/>`;
}
