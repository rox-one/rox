import { prefersReducedMotion } from '@core/util/prefersReducedMotion';
import { animate, stagger } from 'motion';
import { onCleanup, onMount } from 'solid-js';

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/**
 * Lets the `[data-enter]` parts of `root` rise into place one after another,
 * once, when it mounts. With reduced motion they are simply there.
 */
export function createEntrance(root: () => HTMLElement | undefined): void {
  onMount(() => {
    const parts = root()?.querySelectorAll<HTMLElement>('[data-enter]');
    if (!parts?.length || prefersReducedMotion()) return;
    const run = animate(
      parts,
      { opacity: [0, 1], y: [10, 0] },
      { duration: 0.42, delay: stagger(0.05), ease: EASE_OUT }
    );
    onCleanup(() => run.cancel());
  });
}
