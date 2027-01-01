import { UserIcon } from '@core/component/UserIcon';
import { Show } from 'solid-js';

/** A person's picture, with a green dot while they are online. */
export function HomeFace(props: { userId: string; online: boolean }) {
  return (
    <span class="relative flex size-6 shrink-0" aria-hidden="true">
      <UserIcon id={props.userId} size="md" suppressClick showTooltip={false} />
      <Show when={props.online}>
        <span class="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-surface bg-success" />
      </Show>
    </span>
  );
}
