import { prefersReducedMotion } from '@core/util/prefersReducedMotion';
import { animate } from 'motion';
import {
  type Accessor,
  createEffect,
  createSignal,
  on,
  onCleanup,
} from 'solid-js';

/**
 * Follows `target` with a short ease-out, from zero on the first reading.
 * With reduced motion it is always at the target.
 */
export function createSettledNumber(
  target: Accessor<number>
): Accessor<number> {
  const still = prefersReducedMotion();
  const [shown, setShown] = createSignal(0);

  createEffect(
    on(target, (to, previous) => {
      const from = previous ?? 0;
      if (still || from === to) {
        setShown(to);
        return;
      }
      const run = animate(from, to, {
        duration: 0.9,
        ease: [0.22, 1, 0.36, 1],
        onUpdate: setShown,
      });
      onCleanup(() => run.stop());
    })
  );

  return () => (still ? target() : shown());
}
