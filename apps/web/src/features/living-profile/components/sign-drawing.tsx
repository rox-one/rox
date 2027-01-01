import { createMemo, createUniqueId, For, Show } from 'solid-js';
import { drawSign, SIGN_SIZE, type SignLine } from '../core/drawing';
import type { ProfileArea } from '../core/route';
import { AREA_TONE } from './area-tone';

/** A petal for every area, a line in it for everything known. */
export function SignDrawing(props: {
  linesOf: (area: ProfileArea) => readonly SignLine[];
  class?: string;
  /** Without a label the drawing is decoration. */
  label?: string;
  lineWidth?: number;
}) {
  const title = createUniqueId();
  const petals = createMemo(() => drawSign(props.linesOf));
  return (
    <svg
      viewBox={`0 0 ${SIGN_SIZE} ${SIGN_SIZE}`}
      class={props.class}
      role={props.label ? 'img' : undefined}
      aria-labelledby={props.label ? title : undefined}
      aria-hidden={props.label ? undefined : 'true'}
    >
      <Show when={props.label}>
        {(label) => <title id={title}>{label()}</title>}
      </Show>
      <For each={petals()}>
        {(petal) => (
          <g
            class={AREA_TONE[petal.area].line}
            fill="none"
            stroke-linecap="round"
            stroke-width={props.lineWidth ?? 1.6}
          >
            <For each={petal.lines}>
              {(line) => <path d={line.d} opacity={line.opacity} />}
            </For>
          </g>
        )}
      </For>
    </svg>
  );
}
