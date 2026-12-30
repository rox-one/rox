import CaretLeft from '@icon/system/regular/caret-left.svg';
import CaretRight from '@icon/system/regular/caret-right.svg';
import Pause from '@icon/system/regular/pause.svg';
import Play from '@icon/system/regular/play.svg';
import {
  type Component,
  createEffect,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { NoHydration, render } from 'solid-js/web';
import { MODULES, type ModuleId } from '../../core/modules';
import { whenSeen } from '../../primitives/motion';
import { createPlayback } from '../../primitives/playback';
import { loadScene, prerendered, whenNear } from './load-scene';
import { isPageScene, SCENE_TITLES, type SceneId } from './scene-ids';
import { keepHeight, showStill } from './stills';
import { type SceneSteps, Turn } from './turn';

async function loadVariant(id: SceneId, index: number): Promise<Component> {
  if (index === 0 || isPageScene(id)) return loadScene(id);
  const Scene = (await import('./stories')).STORIES[id][index - 1];
  if (!Scene) throw new Error(`No scene ${index} for ${id}`);
  return Scene;
}

type DeckProps =
  | { id: ModuleId; single?: false }
  | { id: SceneId; single: true };

/** The first example is also the prerendered picture. Keep it in place until
    the selected example is ready. Play runs from the selection to the end. */
export function SceneDeck(props: DeckProps) {
  let host!: HTMLDivElement;
  let dispose: (() => void) | undefined;
  let current: Component | undefined;
  let edited = false;
  let retryInitial: () => Promise<void>;
  let request = 0;
  let gone = false;
  const { playing, play, pause, reduced } = createPlayback();
  const [steps, setSteps] = createSignal<SceneSteps>();
  const [live, setLive] = createSignal(false);
  const [shown, setShown] = createSignal(0);
  const [pending, setPending] = createSignal<number>();
  const [failed, setFailed] = createSignal(false);
  const titles = () => (props.single ? [] : SCENE_TITLES[props.id]);
  const choice = () => pending() ?? shown();
  const moduleTitle = MODULES.find((item) => item.id === props.id)?.title;
  const action = () => (playing() ? 'Пауза' : 'Запустить показ');

  const take = () => {
    edited = true;
    pause();
  };
  const draw = (Scene: Component) => {
    dispose?.();
    host.replaceChildren();
    dispose = render(
      () => (
        <Turn.Provider
          value={{
            playing,
            reduced,
            register: setSteps,
            pause,
            take,
            done: next,
          }}
        >
          <Scene />
        </Turn.Provider>
      ),
      host
    );
    current = Scene;
    edited = false;
  };
  const toggle = () => {
    if (playing()) {
      pause();
      return;
    }
    // At the bottom edge only the controls may be visible. Bring the
    // example into view before its observer can immediately pause it.
    if (host.getBoundingClientRect().top >= window.innerHeight)
      host.scrollIntoView({ block: 'center', behavior: 'instant' });
    if (edited && current) draw(current);
    play();
  };

  // A new choice or a press in the existing scene cancels a late import.
  const stop = () => {
    pause();
    request++;
    setPending(undefined);
  };
  const show = async (index: number, automatic = false) => {
    if (!automatic) stop();
    setFailed(false);
    if (index === shown()) return;
    const token = ++request;
    if (!automatic) setPending(index);
    try {
      const Scene = await loadVariant(props.id, index);
      if (gone || token !== request) return;
      draw(Scene);
      setShown(index);
      setPending(undefined);
    } catch {
      if (gone || token !== request) return;
      stop();
      if (!host.childElementCount && current) draw(current);
      setFailed(true);
    }
  };
  function next() {
    if (shown() + 1 < titles().length) void show(shown() + 1, true);
    else pause();
  }
  const move = (by: number) => {
    const count = titles().length;
    void show((choice() + by + count) % count);
  };

  const moveStep = (by: number) => {
    const cursor = steps();
    if (!cursor || pending() !== undefined) return;
    const index = (cursor.index() + by + cursor.count) % cursor.count;
    // Interactive edits can mask later steps (a task opens over the inbox).
    // Reset only on an explicit step change, keeping the controls in place.
    if (edited && current) draw(current);
    steps()?.select(index);
  };

  createEffect(() => {
    if (!playing()) return;
    const unwatch = whenSeen(host, () => {}, { part: 0, leave: pause });
    onCleanup(() => {
      unwatch();
      // Covers a hidden tab, reduced motion and another card starting.
      if (pending() === undefined) request++;
    });
  });

  onMount(() => {
    showStill(host);
    const watch = whenNear(
      host,
      async () => {
        setFailed(false);
        const Scene = await loadScene(props.id);
        if (gone) return;
        draw(Scene);
        setLive(true);
      },
      () => {
        if (!gone) setFailed(true);
      }
    );
    retryInitial = watch.retry;
    const release = typeof ResizeObserver !== 'undefined' && keepHeight(host);
    onCleanup(() => {
      gone = true;
      watch.stop();
      if (release) release();
      dispose?.();
    });
  });
  return (
    <div class="rs-deck" data-playing={playing()} data-single={props.single}>
      <div
        class="rs-deck-controls"
        role="group"
        aria-label={moduleTitle ?? 'Пример'}
      >
        <Show when={live()}>
          <Show when={!props.single}>
            <select
              aria-label={`Примеры · ${moduleTitle}`}
              value={choice()}
              onFocus={pause}
              onPointerEnter={pause}
              onPointerDown={pause}
              onChange={(event) => void show(event.currentTarget.selectedIndex)}
            >
              <For each={titles()}>
                {(title, index) => <option value={index()}>{title}</option>}
              </For>
            </select>
            <span class="rs-deck-count" aria-hidden="true">
              {choice() + 1} / {titles().length}
            </span>
            <button
              type="button"
              aria-label="Предыдущий пример"
              onFocus={pause}
              onPointerEnter={pause}
              onClick={() => move(-1)}
            >
              <CaretLeft width="16" height="16" aria-hidden="true" />
            </button>
          </Show>
          <Show when={!reduced()}>
            <button
              type="button"
              class="rs-deck-play"
              aria-label={action()}
              disabled={pending() !== undefined}
              onClick={toggle}
            >
              <Show
                when={playing()}
                fallback={<Play width="16" height="16" aria-hidden="true" />}
              >
                <Pause width="16" height="16" aria-hidden="true" />
              </Show>
              <Show when={props.single}>{action()}</Show>
            </button>
          </Show>
          <Show when={!props.single}>
            <button
              type="button"
              aria-label="Следующий пример"
              onFocus={pause}
              onPointerEnter={pause}
              onClick={() => move(1)}
            >
              <CaretRight width="16" height="16" aria-hidden="true" />
            </button>
            <span class="rx-sr-only" aria-live={playing() ? 'off' : 'polite'}>
              {titles()[shown()]}
            </span>
          </Show>
          <Show when={reduced() && steps()}>
            {(cursor) => (
              <div class="rs-deck-steps" role="group" aria-label="Шаги примера">
                <button
                  type="button"
                  aria-label="Предыдущий шаг"
                  disabled={pending() !== undefined}
                  onClick={() => moveStep(-1)}
                >
                  <CaretLeft width="16" height="16" aria-hidden="true" />
                  <span>Предыдущий</span>
                </button>
                <span
                  class="rs-deck-step-count"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  Шаг {cursor().index() + 1} из {cursor().count}
                </span>
                <button
                  type="button"
                  aria-label="Следующий шаг"
                  disabled={pending() !== undefined}
                  onClick={() => moveStep(1)}
                >
                  <span>Следующий</span>
                  <CaretRight width="16" height="16" aria-hidden="true" />
                </button>
              </div>
            )}
          </Show>
        </Show>
      </div>
      <Show when={failed()}>
        <span role="status">
          Не удалось открыть пример.{' '}
          <Show when={!live()} fallback="Выберите пример ещё раз.">
            <button type="button" onClick={() => void retryInitial()}>
              Повторить
            </button>
          </Show>
        </span>
      </Show>
      <div
        ref={host}
        class="rs-host"
        data-scene={props.id}
        data-live={live()}
        aria-busy={pending() !== undefined}
        inert={!live()}
        onPointerEnter={pause}
        onPointerDown={stop}
        onFocusIn={stop}
        onClick={(event) => {
          stop();
          // A switch or booking button can edit local state without moving
          // the scene's own cursor. Hover and focus should only pause it.
          if (
            event.target instanceof Element &&
            event.target.closest(
              '[aria-pressed], [aria-checked], [aria-expanded]'
            )
          )
            edited = true;
        }}
      >
        <NoHydration>{prerendered?.[props.id]({})}</NoHydration>
      </div>
    </div>
  );
}
