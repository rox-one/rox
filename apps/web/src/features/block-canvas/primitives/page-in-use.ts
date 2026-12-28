import { onCleanup } from 'solid-js';

/** Hands rest for less than this between two movements of one task. */
const REST_MS = 1_000;

const INPUTS = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'wheel',
  'keydown',
] as const;

/**
 * Tells whether the person is at the page right now: a button is held, or the
 * last input came a moment ago. Work that takes the main thread for longer than
 * a frame waits while it is so.
 */
export function createPageInUse(): () => boolean {
  let last = Number.NEGATIVE_INFINITY;
  let held = false;
  const note = (event: Event) => {
    last = performance.now();
    if (event.type.startsWith('pointer'))
      held = (event as PointerEvent).buttons !== 0;
  };
  const how = { capture: true, passive: true };
  for (const type of INPUTS) window.addEventListener(type, note, how);
  onCleanup(() => {
    for (const type of INPUTS) window.removeEventListener(type, note, how);
  });
  return () => held || performance.now() - last < REST_MS;
}
