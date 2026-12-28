import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_MERCURY_SETTINGS } from '../../mercury/settings';
import { mercurySettings } from '../../signals/mercurySignals';
import {
  currentThemeId,
  liveThemeFinish,
  setUserThemes,
  themeColorTokens,
  userThemes,
} from '../../signals/themeSignals';
import {
  applyTheme,
  clearThemePreview,
  previewTheme,
  saveTheme,
  updateMercurySettings,
} from '../themeUtils';

const MERCURY = 'rox-mercury-light';

beforeEach(() => {
  vi.useFakeTimers();
  setUserThemes([]);
});
afterEach(() => {
  updateMercurySettings(DEFAULT_MERCURY_SETTINGS);
  vi.advanceTimersToNextFrame();
  vi.useRealTimers();
});

describe('the finish of a theme', () => {
  it('leaves with its theme, and a preview gives it back', () => {
    applyTheme(MERCURY);
    expect(liveThemeFinish()?.material).toBe('mercury');
    previewTheme('Macro Light');
    expect(liveThemeFinish()).toBeUndefined();
    clearThemePreview();
    expect(liveThemeFinish()?.material).toBe('mercury');
    applyTheme('Macro Dark');
    expect(liveThemeFinish()).toBeUndefined();
  });

  it('stays with a copy a person saves', () => {
    applyTheme(MERCURY);
    saveTheme('Mine');
    applyTheme('Macro Light');
    applyTheme(userThemes()[0].id);
    expect(liveThemeFinish()).toEqual({
      material: 'mercury',
      radius: 10,
      density: 'compact',
    });
  });
});

describe('tuning Mercury', () => {
  it('restyles the open theme once a frame with the last change of each setting', () => {
    applyTheme(MERCURY);
    const before = themeColorTokens()['surface-0'];
    updateMercurySettings({ strength: 60 });
    updateMercurySettings({ strength: 100, radius: 18 });
    expect(themeColorTokens()['surface-0']).toBe(before);
    vi.advanceTimersToNextFrame();
    expect(themeColorTokens()['surface-0']).not.toBe(before);
    expect(liveThemeFinish()?.radius).toBe(18);
    expect(mercurySettings()).toMatchObject({ strength: 100, radius: 18 });
  });

  it('does not switch a person who uses another theme', () => {
    applyTheme('Macro Light');
    const before = { ...themeColorTokens() };
    updateMercurySettings({ color: '#8944c7' });
    vi.advanceTimersToNextFrame();
    expect(currentThemeId()).toBe('Macro Light');
    expect(themeColorTokens()).toEqual(before);
  });
});
