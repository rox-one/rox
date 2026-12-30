import {
  type Accessor,
  createEffect,
  createSignal,
  onCleanup,
  onMount,
  untrack,
  useContext,
} from 'solid-js';
import { isHinted } from './hint';
import { Turn } from './turn';

/** How long a scene waits after a visitor has pressed something in it. */
const HOLD_MS = 7000;
/** After this many rounds a scene rests until it comes into view again. */
const ROUNDS = 3;
/** The finished picture stays this long before the next scene comes. */
const SHOWN_MS = 2600;

/**
 * Plays a drawn piece of the product as numbered steps.
 *
 * The prerendered page and a page without scripts show `rest`, so that step has
 * to be the finished picture. The steps are small and stay in their panel, so
 * they also play for a visitor who asked for less motion.
 * Steps advance only while the scene is on screen, and they wait while someone
 * points at it, has the focus inside it or reads a hint. After a few rounds a
 * scene stops on `rest` by itself; one that shares its card hands over to the
 * next after a single round. Pages have no switch for movement.
 */
export function createScene(options: {
  steps: number;
  rest: number;
  interval: number;
}): {
  ref: (element: HTMLElement) => void;
  step: Accessor<number>;
  /** Jumps to a step after a press and stays there for a while. */
  go: (step: number) => void;
  /** Leaves the scene to the visitor for good. */
  take: () => void;
} {
  const turn = useContext(Turn);
  const [step, setStep] = createSignal(turn?.isFresh ? 0 : options.rest);
  const [playing, setPlaying] = createSignal(false);
  const [taken, setTaken] = createSignal(false);
  let element!: HTMLElement;
  let pointed = false;
  let holdUntil = 0;
  let ticks = 0;
  const hold = () => {
    holdUntil = performance.now() + HOLD_MS;
  };

  onMount(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => setPlaying(Boolean(entry?.isIntersecting)),
      { threshold: 0.3 }
    );
    observer.observe(element);
    const enter = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') pointed = true;
    };
    const leave = () => {
      pointed = false;
    };
    element.addEventListener('pointerenter', enter);
    element.addEventListener('pointerleave', leave);
    element.addEventListener('click', hold);
    onCleanup(() => {
      observer.disconnect();
      element.removeEventListener('pointerenter', enter);
      element.removeEventListener('pointerleave', leave);
      element.removeEventListener('click', hold);
    });
  });

  createEffect(() => {
    if (!playing() || taken()) return;
    ticks = 0;
    let shown = 0;
    const timer = window.setInterval(() => {
      if (pointed || document.hidden || performance.now() < holdUntil) return;
      if (element.matches(':focus-visible, :has(:focus-visible)')) return;
      if (isHinted(element)) return;
      if (untrack(step) === options.rest) {
        if (turn && ticks >= options.steps - 1) {
          shown += options.interval;
          if (shown >= SHOWN_MS) turn.done();
          return;
        }
        if (ticks >= ROUNDS * options.steps) return;
      }
      ticks += 1;
      setStep((current) => (current + 1) % options.steps);
    }, options.interval);
    onCleanup(() => window.clearInterval(timer));
  });

  return {
    ref: (node) => {
      element = node;
    },
    step,
    go: (next) => {
      hold();
      ticks = 0;
      setStep(next);
    },
    take: () => setTaken(true),
  };
}
