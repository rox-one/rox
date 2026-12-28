import { isMercuryLive } from '@app/features/theme/signals/themeSignals';
import { onMount, Show } from 'solid-js';
import { attachSelectionLens } from '../motion/selection-lens';

function Lens() {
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

/**
 * The backing of the chosen option in a group, in the theme that lets it
 * travel. It goes first in a positioned group marked `data-lens-group`; the
 * options stand over it and drop their own backing in that theme. Other themes
 * have no lens and pay nothing for it.
 */
export function SelectionLens() {
  return (
    <Show when={isMercuryLive()}>
      <Lens />
    </Show>
  );
}
