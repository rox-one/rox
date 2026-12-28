import { useViewShell, ViewSidebar } from '@app/components/view-shell';
import type { ContactEntry } from '@app/features/contacts/core/contact-entries';
import { ContactsPane } from '@app/features/contacts/views/contacts-pane';
import { pendingDirectMessageRecipient } from '@channel/primitives/pending-direct-messages';
import { useSplitLayout } from '@components/app/split-layout/layout';
import { useOptionalChannelDirectory } from '@core/context/channels';
import { useUserId } from '@core/context/user';
import { isTouchDevice } from '@core/mobile/isTouchDevice';
import { fireAndForget } from '@core/util/fireAndForget';
import {
  openDirectMessage,
  useOpenDirectMessage,
} from '@core/util/open-direct-message';
import { createSignal, Show } from 'solid-js';
import { useChannelsView } from '../channels-view-context';
import { ChatListHeading, ChatListTop } from './ChatListSwitch';

/** Contacts in the place of Chat's conversation list. */
export function ChatContacts() {
  const { mobileLayout, selectedChannel, setSelectedChannel } =
    useChannelsView();
  const shell = useViewShell();
  const viewerId = useUserId();
  const directory = useOptionalChannelDirectory();
  const openInSplit = useOpenDirectMessage();
  const { openWithSplit } = useSplitLayout();
  const [opened, setOpened] = createSignal<{
    userId: string;
    channelId: string;
  }>();
  let latest = 0;

  const activeUserId = () => {
    const channelId = selectedChannel()?.id;
    if (!channelId) return undefined;
    const last = opened();
    return last?.channelId === channelId
      ? last.userId
      : pendingDirectMessageRecipient(channelId);
  };

  const openContact = (contact: ContactEntry, event: MouseEvent) => {
    if (mobileLayout() || event.shiftKey) {
      return openInSplit(contact.userId, {
        activate: true,
        preferNewSplit: event.shiftKey,
      });
    }
    const request = ++latest;
    return openDirectMessage(
      viewerId(),
      contact.userId,
      (content) => {
        // A person chosen later wins over a slower lookup.
        if (request !== latest || content.type !== 'channel') return;
        setOpened({ userId: contact.userId, channelId: content.id });
        setSelectedChannel(
          { type: 'channel', id: content.id },
          { focusComposer: !isTouchDevice() }
        );
        if (shell.aside.isSheet()) shell.aside.collapse();
      },
      directory
    );
  };

  return (
    <div class="flex size-full min-h-0 flex-col bg-panel">
      <Show when={!isTouchDevice()}>
        <ViewSidebar.Header>
          <ChatListHeading />
        </ViewSidebar.Header>
      </Show>
      <ContactsPane
        top={<ChatListTop withSwitch={isTouchDevice()} />}
        activeUserId={activeUserId()}
        onOpen={(contact, event) =>
          fireAndForget(openContact(contact, event), 'channels-view.contact')
        }
        onComposeEmail={(email) =>
          openWithSplit(
            {
              type: 'component',
              id: 'email-compose',
              params: { initialTo: [email] },
            },
            { preferNewSplit: false }
          )
        }
      />
    </div>
  );
}
