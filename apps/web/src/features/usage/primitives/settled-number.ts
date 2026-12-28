import { prefersReducedMotion } from '@core/util/prefersReducedMotion';
import { animate } from 'motion';
import { type Accessor, createEffect, createSignal, onCleanup } from 'solid-js';

/**
 * Follows `target` with a short ease-out, from zero on the first reading.
 * With reduced motion it is always at the target.
 */
export function createSettledNumber(
  target: Accessor<number>
): Accessor<number> {
  const still = prefersReducedMotion();
  const [shown, setShown] = createSignal(0);

  createEffect<number>((from) => {
    const to = target();
    if (still || from === to) {
      setShown(to);
      return to;
    }
    const run = animate(from, to, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: setShown,
    });
    onCleanup(() => run.stop());
    return to;
  }, 0);

  return () => (still ? target() : shown());
}
