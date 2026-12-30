import { t } from '@app/lib/i18n';
import { UserNameTrigger } from '@core/component/UserNameTrigger';
import type { MessageData } from '@core/messages/types';
import { getDisplayName, tryRoxId } from '@core/user';
import { useLiveBotSender } from '@queries/bots/profiles';
import {
  getBotDisplayName,
  senderFromStorageId,
} from '@queries/messages/message-sender';
import { cn } from '@ui';
import { Show } from 'solid-js';
import { useMessage } from './context';
import { messageSenderCard } from './sender-card';

type SenderNameProps = {
  class?: string;
  hidden?: boolean;
  /** False for a sender from another service, who has no profile here. */
  interactive?: boolean;
};

/** The sender's name in a message header, which opens their card. */
export function MessageSenderName(props: SenderNameProps) {
  const message = useMessage();
  const sender = useLiveBotSender(
    () => message().sender ?? senderFromStorageId(message().sender_id)
  );
  const card = () =>
    props.interactive === false
      ? undefined
      : messageSenderCard(message(), sender());

  const nameClass = () => cn('text-sm font-medium truncate', props.class);

  return (
    <Show when={!props.hidden}>
      <Show
        when={card()}
        fallback={
          <span class={nameClass()}>
            <SenderName message={message()} />
          </span>
        }
      >
        {(user) => (
          <UserNameTrigger user={user()} class={nameClass()}>
            <SenderName message={message()} />
          </UserNameTrigger>
        )}
      </Show>
    </Show>
  );
}

/** The bare name, for a row or button that is itself the control. */
export function SenderName(props: { message: MessageData }) {
  const roxId = () => tryRoxId(props.message.sender_id);
  const displayName = () => getDisplayName(roxId());
  const sender = useLiveBotSender(
    () => props.message.sender ?? senderFromStorageId(props.message.sender_id)
  );
  const agentName = () => getBotDisplayName(props.message.sender_id, sender());
  const importedName = () => {
    const name = props.message.imported_author?.name?.trim();
    return name ? name : undefined;
  };
  return (
    <>
      {props.message.guest_name
        ? t('common.guestAuthor', { name: props.message.guest_name })
        : (importedName() ?? agentName() ?? displayName())}
    </>
  );
}
