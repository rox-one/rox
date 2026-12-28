import { DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME } from '@theme/constants';
import {
  setDarkModeTheme,
  setLightModeTheme,
  systemMode,
  themeMode,
} from '@theme/signals/themeSignals';
import { updateMercurySettings } from '@theme/utils/themeUtils';
import { themeColorOf } from './core/workspace-accent';

/** Puts the picked accent on the Mercury theme and shows that theme in the mode
 *  the person is in. The person's own themes stay as they are. */
export function applyWorkspaceAccent(color: string) {
  updateMercurySettings({ color: themeColorOf(color) });
  const mode = themeMode() === 'system' ? systemMode() : themeMode();
  if (mode === 'dark') setDarkModeTheme(DEFAULT_DARK_THEME);
  else setLightModeTheme(DEFAULT_LIGHT_THEME);
}
