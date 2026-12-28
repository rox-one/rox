import { ViewSkeleton } from '@app/components/view-shell/ViewSkeleton';
import { t } from '@app/lib/i18n';
import { For } from 'solid-js';

/** Chat while its code loads: the conversation list and the empty main area. */
export function ChannelsViewSkeleton() {
  return (
    <ViewSkeleton.Root asidePreferenceKey="channels">
      <ViewSkeleton.Sidebar
        title={t('channelSections.chat')}
        createLabel={t('create.new')}
        search
        heading={
          <div class="flex gap-1">
            <For each={[t('contacts.chats'), t('contacts.contacts')]}>
              {(tab) => <ViewSkeleton.Control control={tab} />}
            </For>
          </div>
        }
      >
        <ViewSkeleton.Rows label={t('channelsUi.loadingChat')} class="mt-3" />
      </ViewSkeleton.Sidebar>
      <ViewSkeleton.Main title={t('channelSections.chat')}>
        <div class="flex flex-1 items-center justify-center text-ink-muted text-sm">
          {t('channelsUi.selectConversation')}
        </div>
      </ViewSkeleton.Main>
    </ViewSkeleton.Root>
  );
}
