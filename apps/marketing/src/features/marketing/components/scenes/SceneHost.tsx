import { type Component, createSignal, onCleanup, onMount } from 'solid-js';
import { NoHydration, render } from 'solid-js/web';
import type { ModuleId } from '../../core/modules';
import './scenes.css';

/** The scenes are in the prerendered page only; the browser build drops this
    import, so their code is no part of the first load. */
const prerendered: Record<ModuleId, Component> | undefined = import.meta.env.SSR
  ? (await import('./index')).SCENES
  : undefined;

/** Starts a scene's code a little before the visitor reaches it. */
const AHEAD = '300px';

/**
 * Shows a scene as still HTML from the prerendered page and swaps in the
 * working one shortly before it scrolls into view. Both draw the same resting
 * step, so the swap cannot be seen.
 */
export function SceneHost(props: { id: ModuleId }) {
  let host!: HTMLDivElement;
  const [live, setLive] = createSignal(false);
  onMount(() => {
    let dispose: (() => void) | undefined;
    let gone = false;
    const start = async () => {
      let SCENES: Record<ModuleId, Component>;
      try {
        ({ SCENES } = await import('./index'));
      } catch {
        // The still picture stays; the next time it comes near, try again.
        if (!gone) near.observe(host);
        return;
      }
      if (gone) return;
      const Scene = SCENES[props.id];
      host.replaceChildren();
      dispose = render(() => <Scene />, host);
      setLive(true);
    };
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        near.unobserve(host);
        void start();
      },
      { root: host.closest('#app-scroll-root'), rootMargin: AHEAD }
    );
    near.observe(host);
    onCleanup(() => {
      gone = true;
      near.disconnect();
      dispose?.();
    });
  });
  return (
    <div ref={host} class="rs-host" data-live={live()} inert={!live()}>
      <NoHydration>{prerendered?.[props.id]({})}</NoHydration>
    </div>
  );
}
