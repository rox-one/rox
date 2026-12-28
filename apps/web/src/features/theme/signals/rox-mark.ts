import { finishes } from '@core/identity/finish';
import { markChoice } from '@core/identity/material';
import { roxPalettes } from '@core/rox-activity/palettes';
import { makePersisted } from '@solid-primitives/storage';
import { createMemo, createRoot, createSignal, on } from 'solid-js';
import { markFinishOf } from '../utils/mark-finish';
import { htmlColor, liveThemeMode, resolvedThemeColors } from './themeSignals';

/** The person's palette by name, or 'material' to use the finish they chose.
 * Names, not list positions: reordering the picker must not change a choice. */
function readPalette(value: string): { palette: string } {
  let data: unknown;
  try {
    data = JSON.parse(value);
  } catch {
    data = undefined;
  }
  const saved =
    data && typeof data === 'object' && 'palette' in data
      ? data.palette
      : undefined;
  return {
    palette: roxPalettes.find((p) => p.name === saved)?.name ?? 'material',
  };
}

export const [roxMarkChoice, setRoxMarkChoice] = makePersisted(
  createSignal({ palette: 'material' }),
  { name: 'rox-live-mark', deserialize: readPalette }
);

/** The explicitly chosen palette, if any. */
export function roxMarkPalette() {
  return roxPalettes.find((p) => p.name === roxMarkChoice().palette);
}

/** The mark in the colors of the current theme, live previews included. */
export const themeMarkFinish = createRoot(() =>
  createMemo(() => markFinishOf(resolvedThemeColors(), liveThemeMode()))
);

/** The mark as this person sees it everywhere in the app. */
export const markFinish = createRoot(() =>
  createMemo(() => {
    const palette = roxMarkPalette();
    if (palette) {
      const { bg, ink, colors } = palette;
      return {
        sky: bg,
        base: bg,
        ink,
        opacity: 1,
        glow: 0.12,
        error: colors[18],
        approval: colors[15],
      };
    }
    const choice = markChoice();
    return choice === 'theme' ? themeMarkFinish() : finishes[choice];
  })
);

/** Icons outside the app follow committed themes, not transient previews. */
export const committedMarkFinish = createRoot(() =>
  createMemo(on([htmlColor, markChoice, roxMarkChoice], () => markFinish()))
);
