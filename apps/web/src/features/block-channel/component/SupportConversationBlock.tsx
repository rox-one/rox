import { useOperatorChannel } from '@app/features/support-desk/primitives/support-access';
import {
  SupportConversation,
  SupportConversationTitle,
} from '@app/features/support-desk/views/support-conversation';
import { type JSX, Show } from 'solid-js';

/** A support channel its viewer answers as support, opened as a block. */
export function SupportConversationBlock(props: {
  channelId: string;
  showRole: boolean;
  header: (title: JSX.Element) => JSX.Element;
  children: JSX.Element;
}) {
  const channel = useOperatorChannel(() => props.channelId);
  return (
    <Show when={channel() !== undefined} fallback={props.children}>
      <Show when={channel()}>
        {(current) => (
          <>
            {props.header(
              <SupportConversationTitle
                channel={current()}
                showRole={props.showRole}
              />
            )}
            <SupportConversation channel={current()} />
          </>
        )}
      </Show>
    </Show>
  );
}
