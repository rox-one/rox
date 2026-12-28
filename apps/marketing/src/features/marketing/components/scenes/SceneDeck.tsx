import {
  type Component,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { NoHydration, render } from 'solid-js/web';
import type { ModuleId } from '../../core/modules';
import { loadScene, prerendered, whenNear } from './load-scene';
import { SCENE_TITLES } from './scene-ids';
import { keepHeight, showStill } from './stills';
import { Turn } from './turn';

const OUT_MS = 160;

/** Every other scene once, in a random order. */
function shuffled(count: number, without: number): number[] {
  const order = Array.from({ length: count }, (_, index) => index).filter(
    (index) => index !== without
  );
  for (let last = order.length - 1; last > 0; last -= 1) {
    const pick = Math.floor(Math.random() * (last + 1));
    [order[last], order[pick]] = [order[pick]!, order[last]!];
  }
  return order;
}

async function loadVariant(id: ModuleId, index: number): Promise<Component> {
  if (index === 0) return loadScene(id);
  const Scene = (await import('./stories')).STORIES[id][index - 1];
  if (!Scene) throw new Error(`No scene ${index} for ${id}`);
  return Scene;
}

/**
 * The scenes of one card, one after another in a random order. The first is in
 * the prerendered page; the code of the others is loaded when it has been
 * played. A scene hands over by itself (see createScene), so it stays while a
 * visitor points at it or uses it. The card keeps the height of its tallest
 * scene, so the page never moves.
 */
export function SceneDeck(props: { id: ModuleId }) {
  let host!: HTMLDivElement;
  let dots!: HTMLDivElement;
  const [live, setLive] = createSignal(false);
  const [shown, setShown] = createSignal(0);
  const titles = () => SCENE_TITLES[props.id];
  let queue: number[] = [];
  let dispose: (() => void) | undefined;
  let turning = false;
  /** A dot pressed while the scenes change. */
  let wanted: number | undefined;
  let current: Component | undefined;
  let gone = false;

  const draw = (Scene: Component, isFresh: boolean) => {
    dispose?.();
    host.replaceChildren();
    dispose = render(
      () => (
        <Turn.Provider value={{ isFresh, done: next }}>
          <Scene />
        </Turn.Provider>
      ),
      host
    );
    current = Scene;
  };
  const show = async (index: number) => {
    if (gone) return;
    if (turning) {
      wanted = index;
      return;
    }
    turning = true;
    queue = queue.filter((waiting) => waiting !== index);
    try {
      const Scene = await loadVariant(props.id, index);
      if (gone) return;
      await host.animate(
        { opacity: 0, transform: 'translateY(-6px)' },
        { duration: OUT_MS, easing: 'ease-in', fill: 'forwards' }
      ).finished;
      if (gone) return;
      draw(Scene, true);
      setShown(index);
      for (const animation of host.getAnimations()) animation.cancel();
      host.animate(
        { opacity: [0, 1], transform: ['translateY(8px)', 'none'] },
        { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    } catch {
      // The scene before it stays or comes back; its next round tries again.
      if (gone) return;
      for (const animation of host.getAnimations()) animation.cancel();
      if (host.childElementCount === 0 && current) draw(current, false);
    } finally {
      turning = false;
      const pressed = wanted;
      wanted = undefined;
      if (pressed !== undefined && pressed !== shown()) void show(pressed);
    }
  };
  function next() {
    // Someone is choosing with the keyboard; the scene asks again later.
    if (turning || dots.querySelector(':focus-visible')) return;
    if (queue.length === 0) queue = shuffled(titles().length, shown());
    const index = queue.shift();
    if (index !== undefined) void show(index);
  }

  onMount(() => {
    showStill(host);
    const stop = whenNear(host, async () => {
      const Scene = await loadScene(props.id);
      if (gone) return;
      draw(Scene, false);
      setLive(true);
    });
    const release = keepHeight(host);
    onCleanup(() => {
      gone = true;
      stop();
      release();
      dispose?.();
    });
  });
  return (
    <div class="rs-deck">
      <div
        ref={host}
        class="rs-host"
        data-scene={props.id}
        data-live={live()}
        inert={!live()}
      >
        <NoHydration>{prerendered?.[props.id]({})}</NoHydration>
      </div>
      <div ref={dots} class="rs-deck-dots">
        <Show when={live()}>
          <For each={titles()}>
            {(title, index) => (
              <button
                type="button"
                aria-label={`Показать: ${title}`}
                aria-pressed={shown() === index()}
                title={title}
                onClick={() => {
                  if (turning || shown() !== index()) void show(index());
                }}
              />
            )}
          </For>
        </Show>
      </div>
    </div>
  );
}
