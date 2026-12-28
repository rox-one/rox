import {
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  DEFAULT_THEMES,
  ROX_EXTENDED_THEMES,
} from '@theme/constants';
import {
  committedMarkFinish,
  markFinish,
  setRoxMarkChoice,
} from '@theme/signals/rox-mark';
import {
  setHtmlColor,
  setLiveThemeMode,
  setThemeColorTokens,
  themes,
} from '@theme/signals/themeSignals';
import { markFinishOf } from '@theme/utils/mark-finish';
import { resolveThemeColors } from '@theme/utils/resolvedThemeColors';
import Color from 'colorjs.io';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { finishes, night } from './finish';
import { markChoice, markMaterial, setMarkChoice } from './material';
import { signatureMs, signatureTone } from './signature';
import { toneHex } from './tone';

function preview(id: string) {
  const theme = themes().find((t) => t.id === id);
  if (!theme) throw new Error(`Missing theme ${id}`);
  setLiveThemeMode(theme.mode);
  setThemeColorTokens(theme.colorTokens);
}

function applyTheme(id: string) {
  preview(id);
  setHtmlColor({ color: id });
}

beforeEach(() => {
  setMarkChoice('theme');
  setRoxMarkChoice({ palette: 'material' });
});
afterEach(() => applyTheme(DEFAULT_DARK_THEME));

test('the letter and the badge colors read on the tile of every built-in theme', () => {
  const contrast = (a: string, b: string) =>
    new Color(a).contrast(new Color(b), 'WCAG21');
  const weak = [...DEFAULT_THEMES, ...ROX_EXTENDED_THEMES].flatMap((theme) => {
    const colors = resolveThemeColors(theme.colorTokens, theme.mode);
    const finish = markFinishOf(colors, theme.mode);
    const tones = finish.tones ?? [];
    // Also on the way from one color to the next.
    const mixes = Array.from({ length: signatureMs / 40 }, (_, i) =>
      toneHex(tones, signatureTone(i * 40))
    );
    const inks = new Set([finish.ink, ...mixes, finish.error ?? '#A33957']);
    const worst = Math.min(
      ...[...inks].flatMap((ink) =>
        [finish.sky, finish.base].map((tile) => contrast(ink, String(tile)))
      )
    );
    return worst < 3 ? [`${theme.id} ${worst.toFixed(2)}`] : [];
  });
  expect(weak).toEqual([]);
});

test('the default themes use the approved blue and the tile the boot screen draws', () => {
  applyTheme(DEFAULT_LIGHT_THEME);
  expect(markFinish().ink).toBe(finishes.clear.ink);
  expect(markFinish().tones).toEqual(finishes.clear.tones);
  applyTheme(DEFAULT_DARK_THEME);
  expect(markFinish()).toEqual(night);
});

test('a chosen finish or palette stays put when the theme changes', () => {
  setMarkChoice('prism');
  for (const theme of [DEFAULT_LIGHT_THEME, DEFAULT_DARK_THEME]) {
    applyTheme(theme);
    expect(markFinish()).toBe(finishes.prism);
    expect(committedMarkFinish()).toBe(finishes.prism);
  }
  setRoxMarkChoice({ palette: 'Terminal' });
  expect(markFinish()).toMatchObject({ sky: '#CBF94C', ink: '#111510' });
});

test('the tab icon waits for a previewed theme to be kept', () => {
  applyTheme(DEFAULT_LIGHT_THEME);
  const light = markFinish();
  preview(DEFAULT_DARK_THEME);
  expect(markFinish()).toEqual(night);
  expect(committedMarkFinish()).toBe(light);
  applyTheme(DEFAULT_DARK_THEME);
  expect(committedMarkFinish()).toEqual(night);
});

test('surfaces with fixed artwork get a real material while the mark follows the theme', () => {
  expect(markChoice()).toBe('theme');
  expect(markMaterial()).toBe('clear');
  setMarkChoice('frost');
  expect(markMaterial()).toBe('frost');
});
