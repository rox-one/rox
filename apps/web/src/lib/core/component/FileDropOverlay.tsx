import { cn } from '@ui';
import type { ParentProps } from 'solid-js';

/**
 * A themed file drop overlay for use with the fileDrop directive.
 */
export const FileDropOverlay = (props: ParentProps<{ valid?: boolean }>) => {
  const valid = () => props.valid !== false;
  return (
    <div
      class={cn(
        'absolute size-full inset-0 rounded-xl z-modal flex items-center justify-center',
        valid()
          ? 'bg-modal-overlay mercury:bg-panel/85 mercury:outline-2 mercury:-outline-offset-2 mercury:outline-accent/60'
          : 'bg-failure-bg/80'
      )}
    >
      <div class="max-w-[min(28rem,calc(100%-3rem))] min-w-0 bg-surface border border-edge rounded-full shadow-lg shadow-drop-shadow px-4 py-2 flex items-center gap-2 font-sans text-xs text-ink">
        {props.children}
      </div>
    </div>
  );
};
