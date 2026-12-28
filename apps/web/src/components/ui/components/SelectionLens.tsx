import { onMount } from 'solid-js';
import { attachSelectionLens } from '../motion/selection-lens';

/**
 * The backing of the chosen option in a group, in themes that let it travel.
 * It goes first in a positioned group marked `data-lens-group`; the options
 * stand over it and drop their own backing. Other themes don't show it.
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
      class="pointer-events-none absolute top-0 left-0 hidden overflow-clip mercury:block"
    >
      <span
        ref={glint}
        data-lens-glint
        class="absolute inset-y-0 left-0 w-2/5 opacity-0"
      />
    </span>
  );
}
