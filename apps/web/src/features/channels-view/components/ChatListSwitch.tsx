import { ViewSidebar } from '@app/components/view-shell';
import { SupportChannelsLink } from '@app/features/support-desk/views/support-channel-list';
import { t } from '@app/lib/i18n';
import { Tabs } from '@ui';
import { Show } from 'solid-js';
import { useChannelsView } from '../channels-view-context';

function ChatListTabs(props: { inHeader?: boolean }) {
  const { list, setList } = useChannelsView();
  return (
    <Tabs
      aria-label={t('contacts.listSwitch')}
      fullWidth={!props.inHeader}
      size={props.inHeader ? 'sm' : 'md'}
      touch="inset"
      options={[
        { value: 'chats', label: t('contacts.chats') },
        { value: 'contacts', label: t('contacts.contacts') },
      ]}
      // A list kept from when the viewer still answered as support.
      value={list() === 'contacts' ? 'contacts' : 'chats'}
      onChange={setList}
    />
  );
}

/** The list header's name: which of Chat's lists is on screen. */
export function ChatListHeading() {
  return (
    <div class="flex min-w-0 items-center gap-1">
      <ViewSidebar.CloseButton class="shrink-0" />
      <h1 class="sr-only">{t('channelSections.chat')}</h1>
      <ChatListTabs inHeader />
    </div>
  );
}

/**
 * Above Chat's list: the way to the support channels for the people who answer
 * there and, `withSwitch` where the list has no header, the switch to contacts.
 */
export function ChatListTop(props: { withSwitch?: boolean }) {
  const { list, setList } = useChannelsView();
  return (
    <div class="flex shrink-0 flex-col gap-2 px-(--sidebar-gutter) empty:hidden touch:px-(--mobile-chrome-gutter) touch:pt-2 touch:pb-3">
      <Show when={props.withSwitch}>
        <ChatListTabs />
      </Show>
      <Show when={list() !== 'contacts'}>
        <SupportChannelsLink onOpen={() => setList('support')} />
      </Show>
    </div>
  );
}
