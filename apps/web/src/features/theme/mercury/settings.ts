import deepEqual from 'fast-deep-equal';
import { z } from 'zod';
import {
  type ThemeCharacter,
  type ThemeDensity,
  themeCharacters,
  themeDensities,
} from '../types/themeTypes';

/** The accent colors offered as swatches. Any other hex color works too. */
export const MERCURY_COLORS = {
  blue: '#0071e3',
  graphite: '#5c6068',
  purple: '#8944c7',
  pink: '#cf2a70',
  orange: '#b95300',
  green: '#1b7c3b',
} as const;

export const MERCURY_RADIUS_RANGE = { min: 4, max: 20 } as const;

/** What a person can change about the Mercury theme. */
export type MercurySettings = {
  /** How the accent spreads over the metal around the panes. */
  character: ThemeCharacter;
  /** The accent, `#rrggbb`. Every other tint in the theme comes from it. */
  color: string;
  /** How much of the accent the window background takes, in percent. */
  strength: number;
  /** How much of the window background the panes let through, in percent. */
  transparency: number;
  /** Corner radius of a card in pixels. */
  radius: number;
  density: ThemeDensity;
};

export const DEFAULT_MERCURY_SETTINGS: MercurySettings = {
  character: 'polar',
  color: MERCURY_COLORS.blue,
  strength: 30,
  transparency: 35,
  radius: 10,
  density: 'compact',
};

export const isDefaultMercury = (settings: MercurySettings): boolean =>
  deepEqual(settings, DEFAULT_MERCURY_SETTINGS);

/** Reads stored settings; a value it cannot use falls back on its own. */
export const mercurySettingsSchema = z.object({
  character: z.enum(themeCharacters).catch(DEFAULT_MERCURY_SETTINGS.character),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .catch(DEFAULT_MERCURY_SETTINGS.color),
  strength: z.number().min(0).max(100).catch(DEFAULT_MERCURY_SETTINGS.strength),
  transparency: z
    .number()
    .min(0)
    .max(100)
    .catch(DEFAULT_MERCURY_SETTINGS.transparency),
  radius: z
    .number()
    .min(MERCURY_RADIUS_RANGE.min)
    .max(MERCURY_RADIUS_RANGE.max)
    .catch(DEFAULT_MERCURY_SETTINGS.radius),
  density: z.enum(themeDensities).catch(DEFAULT_MERCURY_SETTINGS.density),
}) satisfies z.ZodType<MercurySettings>;
