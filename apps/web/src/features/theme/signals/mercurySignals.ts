import { makePersistedState } from '@app/lib/persistence';
import { createMemo, createRoot, createSignal } from 'solid-js';
import { createMercuryTheme } from '../mercury/create-mercury-theme';
import {
  DEFAULT_MERCURY_SETTINGS,
  isDefaultMercury,
  type MercurySettings,
  mercurySettingsSchema,
} from '../mercury/settings';
import type { ThemeV3 } from '../types/themeTypes';

const STORAGE_KEY = 'rox-mercury-theme';

/** How this person tuned the Mercury themes. One setting serves both modes. */
export const [mercurySettings, setMercurySettings] = makePersistedState(
  createSignal<MercurySettings>(DEFAULT_MERCURY_SETTINGS),
  {
    storages: {
      restore: () => {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (!stored) return;
        return mercurySettingsSchema.safeParse(JSON.parse(stored)).data;
      },
      write: (value) =>
        localStorage.setItem(STORAGE_KEY, JSON.stringify(value)),
    },
  }
);

/**
 * Settings shown in place of the person's own while they compare the two. They
 * are never stored: a reload, or leaving the settings, brings the own ones back.
 */
export const [comparedMercurySettings, setComparedMercurySettings] =
  createSignal<MercurySettings>();

/** The tuned Mercury themes, or none while the built-in ones apply as they are. */
export const tunedMercuryThemes = createRoot(() =>
  createMemo<ThemeV3[]>(() => {
    const settings = comparedMercurySettings() ?? mercurySettings();
    if (isDefaultMercury(settings)) return [];
    return [
      createMercuryTheme('light', settings),
      createMercuryTheme('dark', settings),
    ];
  })
);

export const isMercuryTheme = (id: string): boolean =>
  id === 'rox-mercury-light' || id === 'rox-mercury-dark';
