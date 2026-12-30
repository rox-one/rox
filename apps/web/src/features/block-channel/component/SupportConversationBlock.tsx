import { useOperatorChannel } from '@app/features/support-desk/primitives/support-access';
import { SupportConversation } from '@app/features/support-desk/views/support-conversation';
import type { SupportChannel } from '@service-storage/support';
import { type JSX, Show } from 'solid-js';

/** A support channel its viewer answers as support, opened as a block. */
export function SupportConversationBlock(props: {
  channelId: string;
  header: (channel: SupportChannel) => JSX.Element;
  children: JSX.Element;
}) {
  const channel = useOperatorChannel(() => props.channelId);
  return (
    <Show when={channel() !== undefined} fallback={props.children}>
      <Show when={channel()}>
        {(current) => (
          <>
            {props.header(current())}
            <SupportConversation channel={current()} />
          </>
        )}
      </Show>
    </Show>
  );
}
