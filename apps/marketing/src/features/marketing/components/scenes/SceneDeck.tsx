import Restart from '@icon/system/regular/arrow-counter-clockwise.svg';
import CaretLeft from '@icon/system/regular/caret-left.svg';
import CaretRight from '@icon/system/regular/caret-right.svg';
import Check from '@icon/system/regular/check.svg';
import Link from '@icon/system/regular/link.svg';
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
import { showTime } from '../home/animateHome';
import { type Contract, createContract } from './contract';
import {
  type DemoPosition,
  demoKey,
  demoUrl,
  restoreDemoScroll,
  useDemoLocation,
  useOpenDemo,
} from './demoLinks';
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
  | { id: ModuleId; single?: false; contract: Contract }
  | { id: SceneId; single: true; contract?: Contract };

type Example = {
  node: HTMLDivElement;
  dispose: () => void;
  steps?: SceneSteps;
  edited: boolean;
  Scene: Component;
};

function Clock(props: { steps?: SceneSteps }) {
  let ring!: SVGCircleElement;
  createEffect(() => {
    const time = props.steps?.clock();
    ring.setAttribute(
      'stroke-dashoffset',
      String(time ? time.remaining / time.total : 1)
    );
    if (time?.deadline) onCleanup(showTime(ring, time.deadline, time.total));
  });
  return (
    <svg
      class="rs-deck-clock"
      width="42"
      height="42"
      viewBox="0 0 42 42"
      aria-hidden="true"
    >
      <circle
        ref={ring}
        cx="21"
        cy="21"
        r="19"
        pathLength="1"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-dasharray="1"
        stroke-dashoffset="1"
      />
    </svg>
  );
}

/** Only examples the visitor has opened have a live root. Keeping a visited
 * root detached preserves its edits, scroll positions and paused clock. */
export function SceneDeck(props: DeckProps) {
  let host!: HTMLDivElement;
  let controls!: HTMLDivElement;
  let request = 0;
  let gone = false;
  let retry: () => void;
  const visited = new Map<number, Example>();
  const contract = props.contract ?? createContract();
  const linked = ['mail', 'task', 'doc'].includes(props.id);
  const { playing, play, pause, reduced } = createPlayback();
  const [current, setCurrent] = createSignal<Example>();
  const [edited, setEdited] = createSignal(false);
  const [shown, setShown] = createSignal(0);
  const [pending, setPending] = createSignal<number>();
  const [failed, setFailed] = createSignal(false);
  const [copied, setCopied] = createSignal(false);
  const [fallback, setFallback] = createSignal('');
  const steps = () => current()?.steps;
  const live = () => !!current();
  const busy = () => pending() !== undefined;
  const titles = () => (props.single ? [] : SCENE_TITLES[props.id]);
  const choice = () => pending() ?? shown();
  const moduleTitle = MODULES.find((item) => item.id === props.id)?.title;
  const action = () =>
    playing() ? 'Пауза' : steps()?.started() ? 'Продолжить' : 'Запустить показ';
  const open = useOpenDemo();
  if (props.single) restoreDemoScroll();
  const position = () => ({
    demo: demoKey(props.id, shown()),
    step: (steps()?.index() ?? 0) + 1,
  });

  const take = () => {
    pause();
    const example = current();
    if (example) example.edited = true;
    setEdited(true);
  };

  function createExample(Scene: Component) {
    const example: Example = {
      Scene,
      node: document.createElement('div'),
      edited: false,
      dispose: () => {},
    };
    example.dispose = render(
      () => (
        <Turn.Provider
          value={{
            playing: () => current() === example && playing(),
            contract,
            reduced,
            register: (cursor) => {
              example.steps = cursor;
            },
            pause,
            take,
            done: next,
          }}
        >
          <Scene />
        </Turn.Provider>
      ),
      example.node
    );
    return example;
  }

  function display(index: number, example: Example) {
    visited.set(index, example);
    host.replaceChildren(example.node);
    setShown(index);
    setEdited(example.edited);
    setCurrent(example);
    setPending(undefined);
  }

  const toggle = () => {
    if (playing()) return pause();
    if (host.getBoundingClientRect().top >= window.innerHeight)
      host.scrollIntoView({ block: 'center', behavior: 'instant' });
    play();
  };

  // A new choice or a press in the existing scene cancels a late import.
  function stop() {
    pause();
    request++;
    setPending(undefined);
  }

  async function show(
    index: number,
    options: {
      automatic?: boolean;
      previous?: DemoPosition;
      step?: number;
      reveal?: boolean;
    } = {}
  ) {
    if (!options.automatic) stop();
    setFailed(false);
    const token = ++request;
    setPending(index);
    try {
      let example = visited.get(index);
      if (!example) {
        const Scene = await loadVariant(props.id, index);
        if (gone || token !== request) return;
        example = createExample(Scene);
      }
      const cursor = example.steps;
      if (cursor && options.step !== undefined)
        cursor.select(options.step < cursor.count ? options.step : 0);
      display(index, example);
      if (options.previous) open(position(), options.previous);
      if (options.reveal) {
        controls.scrollIntoView({ block: 'start', behavior: 'instant' });
        controls.focus({ preventScroll: true });
      }
    } catch {
      if (gone || token !== request) return;
      stop();
      retry = () => void show(index, options);
      setFailed(true);
    }
  }

  function next() {
    if (shown() + 1 < titles().length)
      void show(shown() + 1, { automatic: true });
    else pause();
  }
  function select(index: number) {
    const cursor = steps();
    if (!cursor || busy()) return;
    const previous = position();
    stop();
    cursor.select((index + cursor.count) % cursor.count);
    open(position(), previous);
  }
  function reset() {
    const example = current();
    if (!example) return;
    const previous = position();
    stop();
    if (linked) contract.reset();
    example.dispose();
    const fresh = createExample(example.Scene);
    display(shown(), fresh);
    open(position(), previous);
    controls.focus({ preventScroll: true });
  }

  async function share() {
    pause();
    const link =
      window.location.origin + demoUrl(window.location.pathname, position());
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setFallback(link);
    }
  }
  createEffect(() => {
    if (!copied() && !fallback()) return;
    const previous = position();
    const clear = () => {
      setCopied(false);
      setFallback('');
    };
    if (copied()) {
      const timer = window.setTimeout(clear, 2200);
      onCleanup(() => window.clearTimeout(timer));
    }
    onCleanup(() => {
      const next = position();
      if (previous.demo !== next.demo || previous.step !== next.step) clear();
    });
  });

  createEffect(() => {
    if (!playing()) return;
    const unwatch = whenSeen(host, () => {}, { part: 0, leave: pause });
    onCleanup(() => {
      unwatch();
      // Covers a hidden tab, reduced motion and another card starting.
      request++;
      setPending(undefined);
    });
  });

  onMount(() => {
    showStill(host);
    const watch = whenNear(
      host,
      async () => {
        if (!current() && !busy()) await show(0);
      },
      () => setFailed(true)
    );
    const release = typeof ResizeObserver !== 'undefined' && keepHeight(host);
    onCleanup(() => {
      gone = true;
      watch.stop();
      if (release) release();
      for (const example of visited.values()) example.dispose();
    });
  });
  useDemoLocation(props.id, !!props.single, (index, step, reveal) => {
    if (!reveal && index === shown() && step === steps()?.index()) return;
    void show(index, { step, reveal });
  });
  return (
    <div class="rs-deck" data-playing={playing()} data-single={props.single}>
      <div
        ref={controls}
        class="rs-deck-controls"
        role="group"
        tabindex="-1"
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
              onChange={(event) =>
                void show(event.currentTarget.selectedIndex, {
                  previous: position(),
                })
              }
            >
              <For each={titles()}>
                {(title, index) => <option value={index()}>{title}</option>}
              </For>
            </select>
            <span class="rx-sr-only" aria-live={playing() ? 'off' : 'polite'}>
              {titles()[shown()]}
            </span>
          </Show>
          <Show when={!reduced()}>
            <button
              type="button"
              class="rs-deck-play"
              aria-label={action()}
              title={action()}
              disabled={busy()}
              onClick={toggle}
            >
              <Clock steps={steps()} />
              <Show
                when={playing()}
                fallback={<Play width="16" height="16" aria-hidden="true" />}
              >
                <Pause width="16" height="16" aria-hidden="true" />
              </Show>
            </button>
          </Show>
          <button
            type="button"
            aria-label="Скопировать ссылку на шаг"
            title="Скопировать ссылку на шаг"
            disabled={busy()}
            onClick={() => void share()}
          >
            <Show
              when={copied()}
              fallback={<Link width="17" height="17" aria-hidden="true" />}
            >
              <Check width="17" height="17" aria-hidden="true" />
            </Show>
          </button>
          <span class="rx-sr-only" role="status">
            {copied() && 'Ссылка скопирована'}
          </span>
          <Show when={fallback()}>
            <input
              class="rs-deck-url"
              aria-label="Ссылка на шаг"
              readonly
              value={fallback()}
              ref={(input) =>
                queueMicrotask(() => {
                  input.focus();
                  input.select();
                })
              }
            />
          </Show>
          <Show when={steps()}>
            {(cursor) => (
              <div class="rs-deck-steps" role="group" aria-label="Шаги примера">
                <button
                  type="button"
                  aria-label="Предыдущий шаг"
                  disabled={busy()}
                  onClick={() => select(cursor().index() - 1)}
                >
                  <CaretLeft width="16" height="16" aria-hidden="true" />
                </button>
                <span
                  class="rs-deck-step-count"
                  aria-live={playing() ? 'off' : 'polite'}
                  aria-atomic="true"
                >
                  Шаг {cursor().index() + 1} из {cursor().count}
                </span>
                <button
                  type="button"
                  aria-label="Следующий шаг"
                  disabled={busy()}
                  onClick={() => select(cursor().index() + 1)}
                >
                  <CaretRight width="16" height="16" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="С начала"
                  title="С начала"
                  disabled={busy()}
                  onClick={() => select(0)}
                >
                  <Restart width="16" height="16" aria-hidden="true" />
                  <span>С начала</span>
                </button>
              </div>
            )}
          </Show>
          <Show when={edited() || (linked && contract.linked())}>
            <button
              class="rs-deck-reset"
              type="button"
              disabled={busy()}
              onClick={reset}
            >
              Сбросить изменения
            </button>
          </Show>
        </Show>
      </div>
      <Show when={failed()}>
        <span role="status">
          Не удалось открыть пример.{' '}
          <button type="button" onClick={() => retry()}>
            Повторить
          </button>
        </span>
      </Show>
      <div
        ref={host}
        class="rs-host"
        data-scene={props.id}
        data-live={live()}
        aria-busy={busy()}
        inert={!live()}
        onPointerEnter={pause}
        onPointerDown={stop}
        onFocusIn={stop}
        onClick={(event) => {
          stop();
          if (
            event.target instanceof Element &&
            event.target.closest(
              '[aria-pressed], [aria-checked], [aria-expanded]'
            )
          )
            take();
        }}
      >
        <NoHydration>{prerendered?.[props.id]({})}</NoHydration>
      </div>
    </div>
  );
}
