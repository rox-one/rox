import { onCleanup, onMount } from 'solid-js';
import { type Stop, withLibrary } from '../primitives/motion';

export {
  isCalm,
  loadAnime,
  loadSprings as loadSpring,
} from '../primitives/motion';
export type AnimeEngine = typeof import('../primitives/motionAnime');
export type SpringEngine = typeof import('../primitives/motionSprings');

/**
 * Runs an animation of a mounted component once its library is there. `run`
 * returns what to undo when the component goes away. A page that cannot
 * observe itself, or whose library did not load, stays as it was drawn.
 */
export function onEngine<Engine>(
  load: () => Promise<Engine>,
  run: (engine: Engine) => Stop | undefined
) {
  onMount(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    onCleanup(withLibrary(load, run));
  });
}
