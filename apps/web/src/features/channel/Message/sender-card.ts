import type { UserCardTarget } from '@core/component/userCardActions';
import type { MessageData } from '@core/messages/types';
import { getDisplayName, tryRoxId } from '@core/user';
import { getBotDisplayName } from '@queries/messages/message-sender';
import type { MessageSender } from '@service-storage/messages';

type SentMessage = Pick<MessageData, 'sender_id' | 'guest_name'>;

/** The card of the agent that sent a message; none for a person or a guest. */
export function agentSenderCard(
  message: SentMessage,
  sender: MessageSender
): UserCardTarget | undefined {
  if (message.guest_name || sender.type !== 'bot') return undefined;
  return {
    displayName: getBotDisplayName(message.sender_id, sender) ?? sender.id,
    id: message.sender_id,
    photoUrl: sender.avatar_url ?? undefined,
  };
}

/**
 * The card of whoever sent a message. Guests, imported authors without an
 * account and unknown call participants have no profile, so they have none.
 */
export function messageSenderCard(
  message: SentMessage,
  sender: MessageSender
): UserCardTarget | undefined {
  if (message.guest_name) return undefined;
  const agent = agentSenderCard(message, sender);
  if (agent) return agent;
  const id = tryRoxId(message.sender_id);
  return id ? { displayName: getDisplayName(id), id } : undefined;
}
