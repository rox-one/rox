import { createEffect, on, onCleanup, onMount } from 'solid-js';
import { loadAnime } from './engines';

/** A number that counts to its new value. */
export function Roll(props: {
  value: number;
  format: (value: number) => string;
  /** Counts from this part of the value when it first appears. */
  from?: number;
  /** What the numbers on the way are rounded to; whole dollars by default. */
  step?: number;
}) {
  let shown!: HTMLSpanElement;
  const state = { value: props.value };
  const write = (value: number) => {
    state.value = value;
    shown.textContent = props.format(value);
  };
  let stop = () => {};
  const count = async (value: number, from?: number) => {
    stop();
    let isStopped = false;
    stop = () => {
      isStopped = true;
    };
    const anime = await loadAnime().catch(() => undefined);
    if (isStopped) return;
    if (!anime) return write(value);
    if (from !== undefined) state.value = from;
    shown.animate?.([{ color: 'var(--tone, var(--rx-accent))' }, {}], {
      duration: 1100,
      easing: 'ease-in',
    });
    const step = props.step ?? 100;
    const run = anime.animate(state, {
      value,
      duration: from === undefined ? 620 : 1200,
      ease: 'outExpo',
      // Round numbers on the way, the exact one at the end.
      onUpdate: () => {
        shown.textContent = props.format(Math.round(state.value / step) * step);
      },
      onComplete: () => write(value),
    });
    stop = () => run.cancel();
  };
  createEffect(
    on(
      () => props.value,
      (value) => void count(value),
      { defer: true }
    )
  );
  onMount(() => {
    if (props.from !== undefined)
      void count(props.value, props.value * props.from);
  });
  onCleanup(() => stop());
  return (
    <span ref={shown} class="rx-roll">
      {props.format(state.value)}
    </span>
  );
}
