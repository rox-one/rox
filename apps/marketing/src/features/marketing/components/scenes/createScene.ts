import {
  type Accessor,
  createEffect,
  createSignal,
  onCleanup,
  onMount,
} from 'solid-js';
import { scenesMoving } from './motion';

/** How long a scene waits after a visitor has pressed something in it. */
const HOLD_MS = 7000;

/**
 * Plays a drawn piece of the product as numbered steps.
 *
 * The prerendered page, a page without scripts and a visitor who asked for
 * less motion all get `rest`, so that step has to show the finished picture.
 * Steps advance only while the scene is on screen, and they wait while someone
 * points at it or has the focus inside it.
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
  const [step, setStep] = createSignal(options.rest);
  const [playing, setPlaying] = createSignal(false);
  const [taken, setTaken] = createSignal(false);
  let element!: HTMLElement;
  let pointed = false;
  let holdUntil = 0;

  onMount(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (calm.matches || typeof IntersectionObserver === 'undefined') return;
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
    onCleanup(() => {
      observer.disconnect();
      element.removeEventListener('pointerenter', enter);
      element.removeEventListener('pointerleave', leave);
    });
  });

  createEffect(() => {
    if (!playing() || !scenesMoving() || taken()) return;
    const timer = window.setInterval(() => {
      if (pointed || document.hidden || performance.now() < holdUntil) return;
      if (element.querySelector(':focus-visible')) return;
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
      holdUntil = performance.now() + HOLD_MS;
      setStep(next);
    },
    take: () => setTaken(true),
  };
}
