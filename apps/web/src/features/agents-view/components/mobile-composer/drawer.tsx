import type { ParentProps } from 'solid-js';
export function MobileComposerDrawer(
  props: ParentProps<{
    open: boolean;
    /** Under the field, where opening it leaves the field in place. */
    below?: boolean;
  }>
) {
  return (
    <div
      class="min-w-0"
      classList={{ 'mb-2': !props.below, 'mt-2': props.below }}
      hidden={!props.open}
      inert={!props.open}
      aria-hidden={!props.open}
    >
      {props.children}
    </div>
  );
}
