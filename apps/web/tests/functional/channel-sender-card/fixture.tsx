import '../../../src/index.css';
import { ChannelMessage } from '@app/features/channel/Message/ChannelMessage';
import { MobileSettingsProvider } from '@app/features/settings/context/mobile-settings';
import { macroLightTheme } from '@app/features/theme/themes/rox-light';
import { applyTheme } from '@app/features/theme/utils/themeUtils';
import { AnalyticsContextProvider } from '@app/lib/analytics/analytics-context';
import { PosthogProvider } from '@app/lib/analytics/posthog';
import { SplitLayoutContext } from '@components/app/split-layout/context';
import type { SplitManager } from '@components/app/split-layout/layoutManager';
import { UserCardDrawer } from '@core/component/UserCardDrawer';
import { EmailLinksContextProvider } from '@core/context/emailLinks';
import { UserContextProvider } from '@core/context/user';
import type { MessageActions, MessageData } from '@core/messages/types';
import { EntityProvider } from '@entity';
import { queryClient } from '@queries/client';
import { MemoryRouter, Route } from '@solidjs/router';
import { QueryClientProvider } from '@tanstack/solid-query';
import { For } from 'solid-js';
import { render } from 'solid-js/web';

/** One message each from a person with a Rox address and one without. */
const MESSAGES: MessageData[] = ['ada', 'grace'].map((name, index) => {
  const at = `2026-12-01T09:0${index}:00Z`;
  return {
    id: `message-${name}`,
    parent: { type: 'channel', id: 'channel-1' },
    content: `Message ${index + 1}`,
    sender_id: `macro|${name}.private@example.com`,
    created_at: at,
    updated_at: at,
    attachments: [],
    reactions: [],
  };
});

const ACTIONS: MessageActions = {
  onReply: () => undefined,
  onReact: () => undefined,
  onCopyLink: () => undefined,
  onCopyMessageText: () => undefined,
};

applyTheme(macroLightTheme.id);

function SenderCardFixture() {
  return (
    <AnalyticsContextProvider>
      <PosthogProvider>
        <QueryClientProvider client={queryClient}>
          <EntityProvider>
            <UserContextProvider>
              <EmailLinksContextProvider>
                <MobileSettingsProvider>
                  <SplitLayoutContext.Provider
                    value={{ manager: {} as SplitManager }}
                  >
                    <div class="flex h-screen flex-col justify-center bg-surface">
                      <For each={MESSAGES}>
                        {(message, index) => (
                          <ChannelMessage
                            message={message}
                            actions={ACTIONS}
                            parent={{ type: 'channel', id: 'channel-1' }}
                            listMeta={{
                              index: index(),
                              isNewMessage: false,
                              isFirstNewMessage: false,
                              previousTopLevelCreatedAt: undefined,
                              isGroupedWithPrevious: false,
                            }}
                          />
                        )}
                      </For>
                    </div>
                    <UserCardDrawer />
                  </SplitLayoutContext.Provider>
                </MobileSettingsProvider>
              </EmailLinksContextProvider>
            </UserContextProvider>
          </EntityProvider>
        </QueryClientProvider>
      </PosthogProvider>
    </AnalyticsContextProvider>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing fixture root');
render(
  () => (
    <MemoryRouter>
      <Route path="*" component={SenderCardFixture} />
    </MemoryRouter>
  ),
  root
);
