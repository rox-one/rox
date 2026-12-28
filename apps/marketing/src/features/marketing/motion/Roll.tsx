import { createEffect, on, onCleanup } from 'solid-js';
import { loadAnime } from './engines';

/** A number that counts to its new value. */
export function Roll(props: {
  value: number;
  format: (value: number) => string;
}) {
  let shown!: HTMLSpanElement;
  const state = { value: props.value };
  const write = (value: number) => {
    state.value = value;
    shown.textContent = props.format(value);
  };
  let stop = () => {};
  createEffect(
    on(
      () => props.value,
      async (value) => {
        stop();
        let isStopped = false;
        stop = () => {
          isStopped = true;
        };
        const anime = await loadAnime().catch(() => undefined);
        if (isStopped) return;
        if (!anime) return write(value);
        shown.animate?.([{ color: 'var(--tone, var(--rx-accent))' }, {}], {
          duration: 1100,
          easing: 'ease-in',
        });
        const run = anime.animate(state, {
          value,
          duration: 620,
          ease: 'outExpo',
          // Whole dollars on the way, the exact amount at the end.
          onUpdate: () => {
            shown.textContent = props.format(
              Math.round(state.value / 100) * 100
            );
          },
          onComplete: () => write(value),
        });
        stop = () => run.cancel();
      },
      { defer: true }
    )
  );
  onCleanup(() => stop());
  return (
    <span ref={shown} class="rx-roll">
      {props.format(state.value)}
    </span>
  );
}
