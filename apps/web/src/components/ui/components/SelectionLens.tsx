import { onMount } from 'solid-js';
import { attachSelectionLens } from '../motion/selection-lens';

/**
 * The backing of the chosen option in a group, which travels between them. It
 * goes first in a positioned group marked `data-lens-group`; the options stand
 * over it and drop their own backing. The theme's finish sets its material and
 * how it moves; the navigation shows it only in Mercury.
 */
export function SelectionLens() {
  let lens!: HTMLSpanElement;
  let glint!: HTMLSpanElement;
  onMount(() => {
    const group = lens.parentElement;
    if (group) attachSelectionLens(group, lens, glint);
  });
  return (
    <span
      ref={lens}
      aria-hidden="true"
      data-selection-lens
      class="pointer-events-none absolute -z-1 top-0 left-0 overflow-clip"
    >
      <span
        ref={glint}
        data-lens-glint
        class="absolute inset-y-0 left-0 w-2/5 opacity-0"
      />
    </span>
  );
}
