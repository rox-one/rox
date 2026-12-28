import { mercurySettings } from '@theme/signals/mercurySignals';
import {
  darkModeTheme,
  lightModeTheme,
  setDarkModeTheme,
  setLightModeTheme,
  setSystemMode,
  setThemeMode,
  userThemes,
} from '@theme/signals/themeSignals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyWorkspaceAccent } from './apply-workspace-accent';
import { themeColorOf } from './core/workspace-accent';

const MINT = '#65d8ac';

beforeEach(() => {
  vi.useFakeTimers();
  setThemeMode('system');
  setLightModeTheme('Paper');
  setDarkModeTheme('Void');
});
afterEach(() => vi.useRealTimers());

describe('the accent picked at sign-up', () => {
  it('tints Mercury and shows it in the mode of the device', () => {
    setSystemMode('light');
    applyWorkspaceAccent(MINT);
    vi.advanceTimersToNextFrame();
    expect(mercurySettings().color).toBe(themeColorOf(MINT));
    expect(lightModeTheme()).toBe('rox-mercury-light');
    expect(darkModeTheme()).toBe('Void');
  });

  it('follows a mode the person pinned instead of the device', () => {
    setSystemMode('light');
    setThemeMode('dark');
    applyWorkspaceAccent(MINT);
    expect(darkModeTheme()).toBe('rox-mercury-dark');
    expect(lightModeTheme()).toBe('Paper');
  });

  it('leaves no copies in the theme list when a person tries several', () => {
    for (const color of [MINT, '#f77d67', '#7abde5']) {
      applyWorkspaceAccent(color);
      vi.advanceTimersToNextFrame();
    }
    expect(userThemes()).toEqual([]);
  });
});
