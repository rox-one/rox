import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_MERCURY_SETTINGS } from '../../mercury/settings';
import { mercurySettings } from '../../signals/mercurySignals';
import {
  currentThemeId,
  isThemeSaved,
  liveThemeFinish,
  setIsThemeSaved,
  setUserThemes,
  themeColorTokens,
  userThemes,
} from '../../signals/themeSignals';
import {
  applyTheme,
  clearThemePreview,
  compareMercurySettings,
  exportTheme,
  previewTheme,
  saveTheme,
  updateMercurySettings,
} from '../themeUtils';
import { parseThemeV3Json } from '../themeValidation';

const MERCURY = 'rox-mercury-light';

beforeEach(() => {
  vi.useFakeTimers();
  setUserThemes([]);
});
afterEach(() => {
  updateMercurySettings(DEFAULT_MERCURY_SETTINGS);
  vi.advanceTimersToNextFrame();
  vi.useRealTimers();
  vi.unstubAllGlobals();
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
      character: 'polar',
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

  it('gives a slider its new value back within the same event', () => {
    applyTheme(MERCURY);
    updateMercurySettings({ radius: 14 });
    // A slider reports each move twice: the new value, then the one it reads.
    updateMercurySettings({ radius: mercurySettings().radius });
    vi.advanceTimersToNextFrame();
    expect(liveThemeFinish()?.radius).toBe(14);
  });

  it('shows the original while comparing, and then the tuned one again', () => {
    applyTheme(MERCURY);
    updateMercurySettings({ radius: 18 });
    vi.advanceTimersToNextFrame();
    compareMercurySettings(DEFAULT_MERCURY_SETTINGS);
    vi.advanceTimersToNextFrame();
    expect(liveThemeFinish()?.radius).toBe(DEFAULT_MERCURY_SETTINGS.radius);
    compareMercurySettings();
    vi.advanceTimersToNextFrame();
    expect(liveThemeFinish()?.radius).toBe(18);
  });

  it.each([{ comparing: false }, { comparing: true }])(
    'keeps an open draft when the settings close (comparing: $comparing)',
    ({ comparing }) => {
      applyTheme(MERCURY);
      updateMercurySettings({ radius: 18 });
      vi.advanceTimersToNextFrame();
      if (comparing) compareMercurySettings(DEFAULT_MERCURY_SETTINGS);
      vi.advanceTimersToNextFrame();
      setIsThemeSaved(false);
      compareMercurySettings();
      vi.advanceTimersToNextFrame();
      expect(isThemeSaved()).toBe(false);
    }
  );

  it('does not switch a person who uses another theme', () => {
    applyTheme('Macro Light');
    const before = { ...themeColorTokens() };
    updateMercurySettings({ color: '#8944c7' });
    vi.advanceTimersToNextFrame();
    expect(currentThemeId()).toBe('Macro Light');
    expect(themeColorTokens()).toEqual(before);
  });
});

describe('copying a theme', () => {
  const copiedId = async () => {
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await exportTheme(MERCURY);
    return parseThemeV3Json(writeText.mock.calls[0][0])?.id;
  };

  it('keeps a tuned Mercury apart from the Mercury of whoever opens it', async () => {
    expect(await copiedId()).toBe(MERCURY);
    updateMercurySettings({ color: '#8944c7' });
    const tuned = await copiedId();
    expect(tuned).not.toBe(MERCURY);
    expect(await copiedId()).toBe(tuned);
    updateMercurySettings({ strength: 80 });
    expect(await copiedId()).not.toBe(tuned);
  });
});
