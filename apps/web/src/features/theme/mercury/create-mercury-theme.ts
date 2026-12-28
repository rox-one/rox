import Color from 'colorjs.io';
import type {
  paletteTokens,
  ThemeCharacter,
  ThemeColorMode,
  ThemeColorTokens,
  ThemeV3,
} from '../types/themeTypes';
import { getDefaultSemanticColorTokens } from '../utils/themeColorTokens';
import {
  BLACK,
  contrast,
  darkest,
  fromLch,
  lch,
  lightest,
  mix,
  over,
  readable,
  toToken,
  WHITE,
} from './color-math';
import type { MercurySettings } from './settings';

const TEXT_CONTRAST = 4.5;
const ICON_CONTRAST = 3;
/** Keeps a very pale or very dark button apart from the window around it. */
const FILL_CONTRAST = 1.5;
/** How dark a pressed row gets, and how much accent a selected row takes. */
const PRESSED_TINT = 0.06;
const SELECTED_TINT = 0.12;
/** The strongest accent tint a tag puts behind its own accent text. */
const TAG_TINT = 0.15;

/** The tint the shell takes: the accent's hue at one lightness, with a share
 *  of the accent's chroma up to a limit. */
type Tone = { l: number; share: number; max: number };

/** What a mode is made of before the person's settings. */
type Material = {
  /** The window background, and the light behind its top left corner. */
  page: Color;
  glow: Color;
  /** How much of the accent's tint those two take at full color strength. */
  pageTint: number;
  glowTint: number;
  tone: Tone;
  /** The navigation is the most colored part of the shell: how much of its
   *  own tint its lit top and its foot take at full color strength. */
  railTint: readonly [top: number, foot: number];
  railTone: Tone;
  /** How much of the tint the far corner gives back. */
  farTint: number;
  /** What panes are painted with over the background. */
  pane: Color;
  /** Related rows lie in a well: how much of the background shows in it, and
   *  how much shade it adds. */
  well: { page: number; shade: number };
  /** The lightness and the most chroma of the light on a metal edge. */
  metal: { l: number; max: number };
  /** How much white a card and `surface-2` to `surface-4` add to a pane. */
  card: number;
  raised: readonly [number, number, number];
  /** `content-0` to `content-4`. */
  ink: readonly [string, string, string, string, string];
  /** How much ink the two edge colors take. */
  edge: number;
  mutedEdge: number;
  hues: Record<(typeof paletteTokens)[number], string>;
  /** White over the rail for its hovered, pressed, and open items. */
  rail: Record<'hover' | 'pressed' | 'active' | 'create', number>;
  /** Menus and the message box, at the default transparency. */
  float: string;
};

const MATERIALS: Record<ThemeColorMode, Material> = {
  light: {
    page: new Color('#e9ebef'),
    glow: new Color('#fbfcfd'),
    pageTint: 0.44,
    glowTint: 0.2,
    tone: { l: 0.76, share: 0.32, max: 0.075 },
    railTint: [0.62, 0.94],
    railTone: { l: 0.77, share: 0.42, max: 0.09 },
    farTint: 0.7,
    pane: WHITE,
    well: { page: 0.36, shade: 0.008 },
    metal: { l: 0.8, max: 0.13 },
    card: 0.76,
    raised: [1, 1, 1],
    ink: ['#1d1d1f', '#3f3f44', '#58585d', '#6b6b70', '#747479'],
    edge: 0.1,
    mutedEdge: 0.065,
    hues: {
      red: 'oklch(0.55 0.2 26)',
      orange: 'oklch(0.6 0.16 47)',
      amber: 'oklch(0.61 0.13 70)',
      yellow: 'oklch(0.61 0.12 86)',
      lime: 'oklch(0.59 0.15 131)',
      green: 'oklch(0.58 0.14 150)',
      teal: 'oklch(0.59 0.1 182)',
      cyan: 'oklch(0.59 0.1 215)',
      blue: 'oklch(0.55 0.18 258)',
      violet: 'oklch(0.55 0.2 293)',
      purple: 'oklch(0.55 0.2 306)',
      pink: 'oklch(0.57 0.2 354)',
    },
    rail: { hover: 0.4, pressed: 0.6, active: 0.82, create: 0.66 },
    float: '252 252 254',
  },
  dark: {
    page: new Color('#131417'),
    glow: new Color('#24262b'),
    pageTint: 0.14,
    glowTint: 0.14,
    tone: { l: 0.76, share: 0.32, max: 0.075 },
    railTint: [0.62, 0.4],
    railTone: { l: 0.36, share: 0.46, max: 0.085 },
    farTint: 0.26,
    pane: new Color('#222327'),
    well: { page: 0.42, shade: 0.06 },
    metal: { l: 0.78, max: 0.12 },
    card: 0.045,
    raised: [0.065, 0.095, 0.125],
    ink: ['#f5f5f7', '#d6d6db', '#b4b4bc', '#a1a1a9', '#9a9aa2'],
    edge: 0.1,
    mutedEdge: 0.07,
    hues: {
      red: 'oklch(0.71 0.17 25)',
      orange: 'oklch(0.76 0.15 52)',
      amber: 'oklch(0.8 0.14 75)',
      yellow: 'oklch(0.84 0.14 90)',
      lime: 'oklch(0.82 0.16 128)',
      green: 'oklch(0.77 0.16 150)',
      teal: 'oklch(0.78 0.11 184)',
      cyan: 'oklch(0.79 0.11 213)',
      blue: 'oklch(0.72 0.14 254)',
      violet: 'oklch(0.72 0.15 292)',
      purple: 'oklch(0.73 0.16 307)',
      pink: 'oklch(0.74 0.15 352)',
    },
    rail: { hover: 0.06, pressed: 0.09, active: 0.12, create: 0.08 },
    float: '48 49 54',
  },
};

/** How a character spreads the accent over the shell around the panes. */
type Character = {
  /** Shares of what a mode's material takes of the tint. */
  page: number;
  glow: number;
  rail: number;
  far: number;
  /** Degrees by which the light and the far corner leave the accent's hue. */
  turn: readonly [near: number, far: number];
  /** How much of the accent the metal edges reflect. */
  reflection: number;
};

const CHARACTERS: Record<ThemeCharacter, Character> = {
  silver: {
    page: 0.12,
    glow: 0.12,
    rail: 0.16,
    far: 0.1,
    turn: [0, 0],
    reflection: 0,
  },
  polar: {
    page: 1,
    glow: 1,
    rail: 1,
    far: 0.4,
    turn: [0, 0],
    reflection: 0.7,
  },
  prism: {
    page: 0.8,
    glow: 1.3,
    rail: 1,
    far: 1,
    turn: [-32, 36],
    reflection: 1,
  },
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const white = (alpha: number) => `rgb(255 255 255 / ${alpha})`;

/** A calm tone of the accent; the only color the shell takes. */
function shellTint(accent: Color, tone: Tone, turn: number): Color {
  const { c, h } = lch(accent);
  return fromLch({
    l: tone.l,
    c: clamp(c * tone.share, Math.min(c, 0.014), tone.max),
    h: (h + turn + 360) % 360,
  });
}

/** The primary button and badges: the picked color, with a readable label. */
function buttonColors(accent: Color, panel: Color) {
  // A color that almost carries white is darkened a little for it. A pale one
  // keeps its look and takes a black label.
  const carriesWhite = contrast(accent, WHITE) >= ICON_CONTRAST;
  const fill = carriesWhite
    ? readable(accent, () => WHITE, TEXT_CONTRAST)
    : accent;
  return {
    fill: readable(fill, () => panel, FILL_CONTRAST),
    label: carriesWhite ? WHITE : BLACK,
  };
}

export type MercuryTheme<Mode extends ThemeColorMode> = ThemeV3 & {
  id: `rox-mercury-${Mode}`;
  mode: Mode;
};

/**
 * One tint, the accent's, colors the window background; everything on it is
 * neutral and stands apart by lightness. Panes are the opaque colors a
 * translucent pane would show, because they nest: rows would otherwise be seen
 * through a sticky header, and a header would show as a patch on its pane.
 */
export function createMercuryTheme<Mode extends ThemeColorMode>(
  mode: Mode,
  settings: MercurySettings
): MercuryTheme<Mode> {
  const material = MATERIALS[mode];
  const character = CHARACTERS[settings.character];
  const picked = new Color(settings.color);
  const strength = settings.strength / 100;
  const transparency = settings.transparency / 100;

  const [near, far] = character.turn;
  const tint = shellTint(picked, material.tone, 0);
  const page = mix(
    material.page,
    tint,
    material.pageTint * character.page * strength
  );
  const glow = mix(
    material.glow,
    shellTint(picked, material.tone, near),
    material.glowTint * character.glow * strength
  );
  const farLight = mix(
    page,
    shellTint(picked, material.tone, far),
    material.farTint * character.far * strength
  );
  // The navigation colors early on the slider and levels off, so a low
  // strength already sets it apart from the window.
  const railStrength = character.rail * strength ** 0.7;
  const [topTint, footTint] = material.railTint;
  const railTop = mix(
    glow,
    shellTint(picked, material.railTone, near),
    topTint * railStrength
  );
  const railFoot = mix(
    page,
    shellTint(picked, material.railTone, far),
    footTint * railStrength
  );
  const behindPanes = mix(glow, page, 0.75);
  const paneAlpha = 1 - transparency * 0.6;
  const panel = over(material.pane, paneAlpha, behindPanes);
  // In the dark the glow is as light as a pane, so a side column recedes to
  // the page instead.
  const sidebar = over(
    material.pane,
    paneAlpha - 0.26,
    mode === 'light' ? behindPanes : page
  );
  const card = over(WHITE, material.card, panel);
  const well = over(
    BLACK,
    material.well.shade,
    mix(panel, page, material.well.page)
  );
  const [raised, higher, highest] = material.raised.map((amount) =>
    over(WHITE, amount, panel)
  );

  // Text is fitted to the backgrounds that leave it the least contrast: the
  // darkest surface in light mode and the lightest in dark mode, and a pressed
  // and a selected row on the pane nearest to it.
  const hardestSurface = mode === 'light' ? page : raised;
  const rows = mode === 'light' ? darkest(sidebar, well) : card;
  const { l, c, h } = lch(picked);
  const accent = [
    () => hardestSurface,
    (candidate: Color) => over(candidate, TAG_TINT, rows),
  ].reduce(
    (fitted, backgroundOf) => readable(fitted, backgroundOf, TEXT_CONTRAST),
    mode === 'light'
      ? picked
      : fromLch({ l: Math.max(l, 0.73), c: Math.min(c, 0.15), h })
  );
  const [ink] = material.ink;
  const backgrounds = [
    hardestSurface,
    over(new Color(ink), PRESSED_TINT, rows),
    over(accent, SELECTED_TINT, rows),
  ];
  const fit = (color: string, ratio: number) =>
    toToken(
      backgrounds.reduce(
        (fitted, background) => readable(fitted, () => background, ratio),
        new Color(color)
      )
    );
  const button = buttonColors(picked, panel);
  const rail =
    mode === 'light'
      ? darkest(page, railTop, railFoot)
      : lightest(glow, railTop, railFoot);
  const fitRail = (color: string, alpha: number) =>
    toToken(
      readable(new Color(color), () => over(WHITE, alpha, rail), TEXT_CONTRAST)
    );
  // In light mode a resting item has the least contrast, in dark mode a
  // pressed one.
  const railRest = mode === 'light' ? 0 : material.rail.pressed;
  const edgeLight = (turn: number) => {
    const { c: chroma, h: hue } = lch(picked);
    return fromLch({
      l: material.metal.l,
      c:
        Math.min(chroma, material.metal.max) *
        character.reflection *
        Math.min(1, strength * 2),
      h: (hue + turn + 360) % 360,
    });
  };

  const hues = Object.fromEntries(
    Object.entries(material.hues).map(([hue, color]) => [
      hue,
      fit(color, ICON_CONTRAST),
    ])
  );
  const content = Object.fromEntries(
    material.ink.map((color, level) => [
      `content-${level}`,
      fit(color, TEXT_CONTRAST),
    ])
  );

  const colorTokens: ThemeColorTokens = {
    ...getDefaultSemanticColorTokens(mode),
    'surface-0': toToken(page),
    'surface-1': toToken(panel),
    'surface-2': toToken(raised),
    'surface-3': toToken(higher),
    'surface-4': toToken(highest),
    ...content,
    edge: toToken(over(new Color(ink), material.edge, panel)),
    'edge-muted': toToken(over(new Color(ink), material.mutedEdge, panel)),
    accent: toToken(accent),
    ...hues,
    'backdrop-top': toToken(glow),
    'backdrop-far': toToken(farLight),
    card: toToken(card),
    well: toToken(well),
    reflection: toToken(edgeLight(near)),
    refraction: toToken(edgeLight(far)),
    'view-sidebar': toToken(sidebar),
    float: `rgb(${material.float} / ${clamp(1 - transparency * 0.46, 0.8, 1).toFixed(2)})`,
    'button-primary': toToken(button.fill),
    'button-primary-label': toToken(button.label),
    toast: 'var(--color-float)',
    chrome: 'var(--color-float)',
    input: 'var(--color-control)',
    'input-focus': 'var(--color-control)',
    'rail-bg': toToken(page),
    'rail-top': toToken(railTop),
    'rail-foot': toToken(railFoot),
    'rail-ink-muted': fitRail(content['content-2'], railRest),
    'rail-hover': white(material.rail.hover),
    'rail-pressed': white(material.rail.pressed),
    'rail-active': white(material.rail.active),
    'rail-active-ink': fitRail(toToken(accent), material.rail.active),
    'rail-create-bg': white(material.rail.create),
    'rail-badge': toToken(button.fill),
    'rail-badge-ink': toToken(button.label),
    'rail-edge': 'transparent',
  };

  return {
    id: `rox-mercury-${mode}`,
    name: mode === 'light' ? 'Mercury Light' : 'Mercury Dark',
    version: 3,
    mode,
    finish: {
      material: 'mercury',
      character: settings.character,
      radius: settings.radius,
      density: settings.density,
    },
    colorTokens,
  };
}
