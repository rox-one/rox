export const surfaceTokens = [
  'surface-0',
  'surface-1',
  'surface-2',
  'surface-3',
  'surface-4',
] as const;

export const contentTokens = [
  'content-0',
  'content-1',
  'content-2',
  'content-3',
  'content-4',
] as const;

export const edgeTokens = ['edge', 'edge-muted'] as const;

export const paletteTokens = [
  'red',
  'orange',
  'amber',
  'yellow',
  'lime',
  'green',
  'teal',
  'cyan',
  'blue',
  'violet',
  'purple',
  'pink',
] as const;

export const inputColorTokens = [
  ...surfaceTokens,
  ...contentTokens,
  ...edgeTokens,
  'accent',
  ...paletteTokens,
] as const;

export type InputColorToken = (typeof inputColorTokens)[number];

export const semanticTokens = [
  'surface',
  'inset',
  'ink',
  'ink-muted',
  'ink-subtle',
  'ink-disabled',
  'ink-placeholder',
  'link',
  'link-hover',
  'link-visited',
  'page',
  'panel',
  'dialog',
  'menu',
  'tooltip',
  'toast',
  'input',
  'input-focus',
  'message',
  'inline-code',
  'hover',
  'active',
  'selected',
  'success',
  'warning',
  'failure',
  'priority-urgent',
  'task-status-not-started',
  'task-status-in-progress',
  'task-status-in-review',
  'task-status-completed',
  'task-status-canceled',
  'chrome',
  'rail-bg',
  'rail-ink',
  'rail-ink-muted',
  'rail-hover',
  'rail-pressed',
  'rail-active',
  'rail-active-ink',
  'rail-badge',
  'rail-badge-ink',
  'rail-create-bg',
  'rail-create-ink',
  'rail-edge',
] as const;
export type SemanticToken = (typeof semanticTokens)[number];

/**
 * Tokens with no default: a theme that leaves one out keeps the look written in
 * index.css or at the point of use.
 *
 * - `backdrop-top`, `backdrop-bottom`: the `theme-backdrop` gradient.
 * - `backdrop-far`: the weak light the corner opposite `backdrop-top` gives
 *   back in a theme with a finish.
 * - `rail-top`, `rail-foot`: both ends of the navigation in a theme with a
 *   finish.
 * - `card`: the fill of Home's cards.
 * - `well`: the ground that related rows share in a theme with a finish.
 * - `view-sidebar`: the fill of a view's docked sidebar on desktop.
 * - `float`: the translucent fill of what floats over content in a theme with a
 *   finish: menus, toasts, the message box, and a phone's controls.
 * - `button-primary`: the primary button's fill in light themes, and in both
 *   modes of a theme with a finish. Keep it at 4.5:1 against its label.
 * - `button-primary-label`: the label on that fill in a theme with a finish;
 *   white without it.
 * - `reflection`, `refraction`: the light a metal edge catches near its source
 *   and at its far end.
 */
export const optionalTokens = [
  'backdrop-top',
  'backdrop-bottom',
  'backdrop-far',
  'rail-top',
  'rail-foot',
  'card',
  'well',
  'view-sidebar',
  'float',
  'button-primary',
  'button-primary-label',
  'reflection',
  'refraction',
] as const;

/** Flat, serializable source of truth for authored VNext theme colors. */
export type ThemeColorTokens = Record<string, string>;

export type ThemeColorMode = 'light' | 'dark';

type TokenColor = {
  token: SemanticToken;
  value: { l: number; c: number; h: number };
};

export type ThemeV2 = {
  id: string;
  name: string;
  version: 2;
  depth: number;
  tokens: ThemeV2Tokens;
  overrides?: TokenColor[];
  /** VNext input and semantic colors. Legacy themes omit this field. */
  colorTokens?: ThemeColorTokens;
};

export type ThemeCollectionId =
  | 'core'
  | 'monochrome'
  | 'accessibility'
  | 'signature'
  | 'classic';

export const themeDensities = ['compact', 'loose'] as const;
export type ThemeDensity = (typeof themeDensities)[number];

/** How much color the metal of a theme with a finish shows. */
export const themeCharacters = ['silver', 'polar', 'prism'] as const;
export type ThemeCharacter = (typeof themeCharacters)[number];

/**
 * What a theme changes besides color. A theme without one keeps the corners,
 * shadows, and row heights written in index.css.
 */
export type ThemeFinish = {
  /** Selects the shadows and glass in `mercury/mercury.css`. */
  material: 'mercury';
  /** Selects the reflections on the edges there. */
  character: ThemeCharacter;
  /** Corner radius of a card in pixels; controls and windows follow it. */
  radius: number;
  density: ThemeDensity;
};

/** Token-only theme format. Legacy ramps and depth are generated compatibility
 * state and are deliberately not persisted. */
export type ThemeV3 = {
  id: string;
  name: string;
  version: 3;
  mode: ThemeColorMode;
  collection?: ThemeCollectionId;
  finish?: ThemeFinish;
  colorTokens: ThemeColorTokens;
};

/** The normalized theme shape used by the application at runtime. */
export type Theme = ThemeV3;

export type ThemeV2Tokens = {
  a0: { l: number; c: number; h: number };
  a1: { l: number; c: number; h: number };
  a2: { l: number; c: number; h: number };
  a3: { l: number; c: number; h: number };
  a4: { l: number; c: number; h: number };
  b0: { l: number; c: number; h: number };
  b1: { l: number; c: number; h: number };
  b2: { l: number; c: number; h: number };
  b3: { l: number; c: number; h: number };
  b4: { l: number; c: number; h: number };
  c0: { l: number; c: number; h: number };
  c1: { l: number; c: number; h: number };
  c2: { l: number; c: number; h: number };
  c3: { l: number; c: number; h: number };
  c4: { l: number; c: number; h: number };
};

export type ThemeV1 = {
  id: string;
  name: string;
  version: number;
  tokens: ThemeV1Tokens;
};

export type ThemeV1Tokens = {
  a0: { l: number; c: number; h: number };
  a1: { l: number; c: number; h: number };
  a2: { l: number; c: number; h: number };
  a3: { l: number; c: number; h: number };
  a4: { l: number; c: number; h: number };
  b0: { l: number; c: number; h: number };
  b1: { l: number; c: number; h: number };
  b2: { l: number; c: number; h: number };
  b3: { l: number; c: number; h: number };
  b4: { l: number; c: number; h: number };
  c0: { l: number; c: number; h: number };
  c1: { l: number; c: number; h: number };
  c2: { l: number; c: number; h: number };
  c3: { l: number; c: number; h: number };
  c4: { l: number; c: number; h: number };
};

export type ThemeV0 = {
  id: string;
  name: string;
  specification: {
    '--accent-l': number;
    '--accent-c': number;
    '--accent-h': number;
    '--contrast-l': number;
    '--contrast-l-1': number;
    '--contrast-l-2': number;
    '--contrast-l-3': number;
    '--contrast-l-4': number;
    '--contrast-c': number;
    '--contrast-h': number;
    '--surface-l': number;
    '--surface-l-1': number;
    '--surface-l-2': number;
    '--surface-l-3': number;
    '--surface-l-4': number;
    '--surface-c': number;
    '--surface-h': number;
  };
};
