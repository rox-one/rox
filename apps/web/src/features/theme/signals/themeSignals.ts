import { globalDefaults } from '@app/signal/global-defaults';
import { makePersisted } from '@solid-primitives/storage';
import { createMemo, createRoot, createSignal } from 'solid-js';
import {
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  DEFAULT_THEMES,
  NEUTRAL_DARK_THEME,
  NEUTRAL_LIGHT_THEME,
  ROX_EXTENDED_THEMES,
} from '../constants';
import type {
  ThemeColorTokens,
  ThemeFinish,
  ThemeV0,
  ThemeV1,
  ThemeV3,
} from '../types/themeTypes';
import { hasNoThemeSettings } from '../utils/firstVisit';
import { resolveThemeColors } from '../utils/resolvedThemeColors';
import { normalizeThemeColorTokens } from '../utils/themeColorTokens';
import {
  convertThemev0v1,
  convertThemev1v2,
  convertThemev2v3,
} from '../utils/themeMigrations';
import {
  isThemeV2,
  isThemeV3,
  parseThemeFinish,
} from '../utils/themeValidation';
import { isMercuryTheme, tunedMercuryThemes } from './mercurySignals';

// Read before the signals below: creating and applying them writes these keys.
const firstVisit = hasNoThemeSettings(
  typeof localStorage === 'undefined' ? undefined : localStorage
);

export const [isThemeSaved, setIsThemeSaved] = createSignal<boolean>(true);

/** Resolved semantic colors used by index.html before the app loads. */
export const [htmlColor, setHtmlColor] = makePersisted(
  createSignal<{
    color: string;
    panel?: string;
    ink?: string;
    muted?: string;
    input?: string;
    /** CSS colors of the theme's backdrop gradient, when it has one. */
    backdropTop?: string;
    backdropBottom?: string;
    /** The card radius of a theme with a finish, in pixels. */
    radius?: ThemeFinish['radius'];
  }>({ color: '' }),
  { name: 'html-color-theme' }
);

export const [userThemes, setUserThemes] = makePersisted(
  createSignal<ThemeV3[]>([]),
  { name: 'macro-user-themes' }
);
setUserThemes(
  (userThemes() as unknown[]).flatMap((theme) => {
    if (isThemeV3(theme)) {
      return [
        {
          ...theme,
          finish: parseThemeFinish(theme.finish),
          colorTokens: normalizeThemeColorTokens(theme.colorTokens, theme.mode),
        },
      ];
    }
    if (isThemeV2(theme)) return [convertThemev2v3(theme)];
    if (typeof theme !== 'object' || theme === null) return [];

    const version = (theme as { version?: unknown }).version;
    if (version === 1) {
      return [convertThemev2v3(convertThemev1v2(theme as ThemeV1))];
    }
    if (version === undefined || version === 0) {
      return [
        convertThemev2v3(convertThemev1v2(convertThemev0v1(theme as ThemeV0))),
      ];
    }
    return [];
  })
);

export const [currentThemeId, setCurrentThemeId] = makePersisted(
  createSignal<string>(NEUTRAL_DARK_THEME),
  { name: 'macro-selected-theme' }
);

/** The built-in themes, with Mercury the way this person tuned it. */
export const builtInThemes = createRoot(() =>
  createMemo<ThemeV3[]>(() =>
    DEFAULT_THEMES.map(
      (theme) => tunedMercuryThemes().find(({ id }) => id === theme.id) ?? theme
    )
  )
);

export const themes = createRoot(() =>
  createMemo<ThemeV3[]>(() => [
    ...builtInThemes(),
    ...ROX_EXTENDED_THEMES,
    ...userThemes(),
  ])
);

/** VNext colors currently rendered and edited in the document. */
export const [themeColorTokens, setThemeColorTokens] =
  createSignal<ThemeColorTokens>({});

/** Intrinsic mode of the currently rendered theme. */
export const [liveThemeMode, setLiveThemeMode] = createSignal<'light' | 'dark'>(
  'dark'
);

/** What the currently rendered theme changes besides color. */
export const [liveThemeFinish, setLiveThemeFinish] = createSignal<
  ThemeFinish | undefined
>();

/** Whether the window shows Mercury now, for parts that differ beyond style. */
export const isMercuryLive = () => liveThemeFinish()?.material === 'mercury';

/** Shared concrete colors for integrations which cannot inherit CSS tokens. */
export const resolvedThemeColors = createRoot(() =>
  createMemo(() => resolveThemeColors(themeColorTokens(), liveThemeMode()))
);

/** Icons outside the app follow committed colors, not transient previews. */
export const [committedThemeAccent, setCommittedThemeAccent] = createSignal(
  'oklch(0.7 0.12 250deg)'
);

// Per-mode theme preferences, persisted to localStorage. The active one is
// applied by systemThemeEffect / resolveActiveThemeId (themeUtils.ts): the light
// theme when themeMode is 'light' (or 'system' + OS light), the dark theme when
// 'dark' (or 'system' + OS dark). Null until the person picks one: they then
// follow the platform owner's theme for the mode, or the built-in one.
const [ownLightTheme, setLightModeTheme] = makePersisted(
  createSignal<string | null>(null),
  { name: 'rox-light-mode-theme' }
);
const [ownDarkTheme, setDarkModeTheme] = makePersisted(
  createSignal<string | null>(null),
  { name: 'rox-dark-mode-theme' }
);

export { setDarkModeTheme, setLightModeTheme };

/** The built-in themes this browser started with. Apart from the person's own
 *  picks, so the platform owner's theme still reaches people who made none. */
const [builtInLightTheme, setBuiltInLightTheme] = makePersisted(
  createSignal<string>(NEUTRAL_LIGHT_THEME),
  { name: 'rox-built-in-light-theme' }
);
const [builtInDarkTheme, setBuiltInDarkTheme] = makePersisted(
  createSignal<string>(NEUTRAL_DARK_THEME),
  { name: 'rox-built-in-dark-theme' }
);

const startingTheme = (
  mode: ThemeV3['mode'],
  ownerChoice: string | null | undefined,
  builtIn: string
) =>
  themes().find((theme) => theme.id === ownerChoice && theme.mode === mode)
    ?.id ?? builtIn;

export const lightModeTheme = () =>
  ownLightTheme() ??
  startingTheme('light', globalDefaults().lightTheme, builtInLightTheme());

export const darkModeTheme = () =>
  ownDarkTheme() ??
  startingTheme('dark', globalDefaults().darkTheme, builtInDarkTheme());

/** Whether the light or the dark mode of this person shows Mercury. */
export const isMercuryInUse = () =>
  isMercuryTheme(lightModeTheme()) || isMercuryTheme(darkModeTheme());

/** The "Active theme" mode: pin a fixed light or dark theme, or follow the OS
 *  ('system'). Drives which per-mode theme (lightModeTheme/darkModeTheme) is
 *  live — see resolveActiveThemeId / systemThemeEffect in themeUtils. */
export type ThemeMode = 'light' | 'dark' | 'system';

/** Fallback for the initial themeMode, migrating the pre-"Active theme" setting
 *  (`macro-theme-should-match-system`) so returning users keep their appearance:
 *  auto-detect on → 'system'; auto-detect off (a pinned theme) → the fixed
 *  light/dark mode matching the previously-selected theme. Only used until the
 *  new `macro-theme-mode` key is written. */
function initialThemeMode(): ThemeMode {
  if (typeof localStorage === 'undefined') {
    return 'system';
  }
  const legacy = localStorage.getItem('macro-theme-should-match-system');
  // New/already-migrated users, and anyone who had auto-detect on: follow the OS.
  if (legacy !== 'false') {
    return 'system';
  }
  // Auto-detect was off: pin to the mode matching the previously-selected theme
  // based on the explicit mode stored by V3.
  const pinned = themes().find((theme) => theme.id === currentThemeId());
  if (!pinned) {
    return 'system';
  }
  return pinned.mode;
}

export const [themeMode, setThemeMode] = makePersisted(
  createSignal<ThemeMode>(initialThemeMode()),
  { name: 'macro-theme-mode' }
);

/** Whether every widget on Home has a color of its own. Like the built-in
 *  theme, it starts on for new people only: nobody's Home changes by itself. */
export const [homeWidgetColors, setHomeWidgetColors] = makePersisted(
  createSignal(false),
  { name: 'rox-home-widget-colors' }
);

// Stored at once, because the next visit no longer counts as the first.
if (firstVisit) {
  setHomeWidgetColors(true);
  setBuiltInLightTheme(DEFAULT_LIGHT_THEME);
  setBuiltInDarkTheme(DEFAULT_DARK_THEME);
}

const supportsMatchMedia =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function';

// Tracks the OS color scheme so the active theme can follow it when themeMode is
// 'system'.
export const [systemMode, setSystemMode] = createSignal<'dark' | 'light'>(
  supportsMatchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
);

if (supportsMatchMedia) {
  const darkModeQuery = window.matchMedia('(prefers-color-scheme: dark)');
  darkModeQuery.addEventListener('change', (e: MediaQueryListEvent) => {
    setSystemMode(e.matches ? 'dark' : 'light');
  });
}

// Theme-list filters: whether light and/or dark themes are shown in the list.
export const [showLightThemes, setShowLightThemes] = makePersisted(
  createSignal<boolean>(true),
  { name: 'macro-show-light-themes' }
);
export const [showDarkThemes, setShowDarkThemes] = makePersisted(
  createSignal<boolean>(true),
  { name: 'macro-show-dark-themes' }
);

export const [themeDepth, setThemeDepth] = createSignal<number>(0.15);
