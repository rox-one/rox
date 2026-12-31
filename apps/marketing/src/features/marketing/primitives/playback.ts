import { createMediaQuery } from '@solid-primitives/media';
import { createEffect, createSignal, onCleanup } from 'solid-js';

// Only an explicit action in the browser can claim playback. Losing the
// turn is a real pause, so scrolling back never starts an old scene.
const [active, setActive] = createSignal<symbol>();

export function createPlayback() {
  const id = Symbol();
  const reduced = createMediaQuery('(prefers-reduced-motion: reduce)');
  const playing = () => active() === id;
  const pause = () =>
    setActive((current) => (current === id ? undefined : current));
  const play = () => {
    if (!reduced() && !document.hidden) setActive(id);
  };

  createEffect(() => {
    if (!playing()) return;
    if (reduced()) return pause();
    const visibility = () => {
      if (document.hidden) pause();
    };
    document.addEventListener('visibilitychange', visibility);
    onCleanup(() =>
      document.removeEventListener('visibilitychange', visibility)
    );
  });
  onCleanup(pause);

  return { reduced, playing, play, pause };
}
