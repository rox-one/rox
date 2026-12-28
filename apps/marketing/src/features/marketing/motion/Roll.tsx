import { createEffect, on, onCleanup } from 'solid-js';
import { loadAnime } from './engines';

/**
 * A number that counts to its new value. The final text is in the page at
 * once for the prerendered HTML and for screen readers, which never hear the
 * numbers in between.
 */
export function Roll(props: {
  value: number;
  format: (value: number) => string;
}) {
  let shown!: HTMLSpanElement;
  let current = props.value;
  let stop: (() => void) | undefined;
  createEffect(
    on(
      () => props.value,
      async (value) => {
        stop?.();
        const state = { value: current };
        let isStopped = false;
        stop = () => {
          isStopped = true;
        };
        const anime = await loadAnime().catch(() => undefined);
        if (isStopped) return;
        if (!anime) {
          shown.textContent = props.format(value);
          return;
        }
        const run = anime.animate(state, {
          value,
          duration: 620,
          ease: 'outExpo',
          onUpdate: () => {
            current = state.value;
            shown.textContent = props.format(Math.round(current));
          },
          onComplete: () => {
            current = value;
            shown.textContent = props.format(value);
          },
        });
        stop = () => run.cancel();
      },
      { defer: true }
    )
  );
  onCleanup(() => stop?.());
  return (
    <span class="rx-roll">
      <span class="rx-sr-only">{props.format(props.value)}</span>
      <span ref={shown} aria-hidden="true">
        {props.format(current)}
      </span>
    </span>
  );
}
