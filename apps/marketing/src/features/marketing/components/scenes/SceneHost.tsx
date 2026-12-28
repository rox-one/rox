import { createSignal, onCleanup, onMount } from 'solid-js';
import { NoHydration, render } from 'solid-js/web';
import { loadScene, prerendered, whenNear } from './load-scene';
import type { SceneId } from './scene-ids';
import { keepHeight, showStill } from './stills';

/**
 * Shows a scene as still HTML from the prerendered page and swaps in the
 * working one shortly before it scrolls into view. Both draw the same resting
 * step, so the swap cannot be seen.
 */
export function SceneHost(props: { id: SceneId }) {
  let host!: HTMLDivElement;
  const [live, setLive] = createSignal(false);
  onMount(() => {
    showStill(host);
    let dispose: (() => void) | undefined;
    let gone = false;
    const stop = whenNear(host, async () => {
      const Scene = await loadScene(props.id);
      if (gone) return;
      host.replaceChildren();
      dispose = render(() => <Scene />, host);
      setLive(true);
    });
    const release = keepHeight(host);
    onCleanup(() => {
      gone = true;
      release();
      stop();
      dispose?.();
    });
  });
  return (
    <div
      ref={host}
      class="rs-host"
      data-scene={props.id}
      data-live={live()}
      inert={!live()}
    >
      <NoHydration>{prerendered?.[props.id]({})}</NoHydration>
    </div>
  );
}
