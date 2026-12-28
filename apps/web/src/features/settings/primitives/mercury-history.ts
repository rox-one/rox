import type { MercurySettings } from '@theme/mercury/settings';
import { mercurySettings } from '@theme/signals/mercurySignals';
import { updateMercurySettings } from '@theme/utils/themeUtils';
import deepEqual from 'fast-deep-equal';
import { createSignal } from 'solid-js';

const MAX_STEPS = 50;
/** Changes of one setting this close together are one drag of its slider. */
const SAME_DRAG_MS = 800;

/** Changes to the Mercury theme that can be taken back while the page is open. */
export function createMercuryHistory() {
  const [past, setPast] = createSignal<readonly MercurySettings[]>([]);
  let last: { setting: string; at: number } | undefined;

  return {
    canUndo: () => past().length > 0,
    change: (patch: Partial<MercurySettings>) => {
      const before = mercurySettings();
      if (deepEqual({ ...before, ...patch }, before)) return;
      const setting = Object.keys(patch).join();
      const at = Date.now();
      const isSameDrag =
        last?.setting === setting && at - last.at < SAME_DRAG_MS;
      last = { setting, at };
      if (!isSameDrag) setPast([...past(), before].slice(-MAX_STEPS));
      updateMercurySettings(patch);
    },
    undo: () => {
      const previous = past().at(-1);
      if (!previous) return;
      last = undefined;
      setPast(past().slice(0, -1));
      updateMercurySettings(previous);
    },
  };
}
