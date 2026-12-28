import { onMount } from 'solid-js';
import { drawStroke } from '../motion/effects';
import { cn } from '../utils/classname';

/**
 * A check mark whose stroke is drawn when what it marks has just been done.
 *
 * @do Set `justDone` only for the event itself, not for a row that was done
 *   before it came on screen.
 */
export function DrawnCheck(props: { justDone?: boolean; class?: string }) {
  let stroke!: SVGPathElement;
  onMount(() => {
    if (props.justDone) drawStroke(stroke);
  });
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.9"
      stroke-linecap="round"
      stroke-linejoin="round"
      class={cn('size-4', props.class)}
    >
      <path
        ref={stroke}
        d="M3.4 8.4 6.6 11.5 12.6 4.9"
        pathLength="1"
        stroke-dasharray="1 2"
      />
    </svg>
  );
}
