import { onCleanup, onMount } from 'solid-js';

export type AnimeEngine = typeof import('./anime-engine');
export type SpringEngine = typeof import('./spring-engine');

/** Both libraries come after the page is shown and only once. */
export const loadAnime = () => import('./anime-engine');
export const loadSpring = () => import('./spring-engine');

/** Asked at the moment of moving, so a changed setting counts at once. */
export const isCalm = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Runs an animation of a mounted component once its library is there. `run`
 * returns what to undo when the component goes away. A page that cannot
 * observe itself, or whose library did not load, stays as it was drawn.
 */
export function onEngine<Engine>(
  load: () => Promise<Engine>,
  run: (engine: Engine) => (() => void) | undefined
) {
  onMount(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    let isGone = false;
    let stop: (() => void) | undefined;
    onCleanup(() => {
      isGone = true;
      stop?.();
    });
    load().then(
      (engine) => {
        if (!isGone) stop = run(engine);
      },
      () => {}
    );
  });
}
