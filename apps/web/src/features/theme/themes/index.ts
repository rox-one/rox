import { createMercuryTheme } from '../mercury/create-mercury-theme';
import { DEFAULT_MERCURY_SETTINGS } from '../mercury/settings';
import type { ThemeV3 } from '../types/themeTypes';
import { decepticonTheme } from './decepticon';
import { emberTheme } from './ember';
import { floraTheme } from './flora';
import { lapisTheme } from './lapis';
import { moonTheme } from './moon';
import { paperTheme } from './paper';
import { rainTheme } from './rain';
import { macroDarkTheme } from './rox-dark';
import { macroGruvboxTheme } from './rox-gruvbox';
import { macroLightTheme } from './rox-light';
import { roxSkyTheme } from './rox-sky';
import { satsumaTheme } from './satsuma';
import { spiritTheme } from './spirit';
import { voidTheme } from './void';

export type { RoxThemeCollectionMeta } from './rox-collections';
export { ROX_EXTENDED_THEMES, ROX_THEME_COLLECTIONS } from './rox-collections';

// Ordered for the theme picker: dark themes first, then light ones, both led by
// Mercury.
export const DEFAULT_THEMES = [
  createMercuryTheme('dark', DEFAULT_MERCURY_SETTINGS),
  macroDarkTheme,
  macroGruvboxTheme,
  voidTheme,
  emberTheme,
  spiritTheme,
  moonTheme,
  rainTheme,
  createMercuryTheme('light', DEFAULT_MERCURY_SETTINGS),
  roxSkyTheme,
  macroLightTheme,
  satsumaTheme,
  lapisTheme,
  floraTheme,
  paperTheme,
  decepticonTheme,
] satisfies ThemeV3[];
