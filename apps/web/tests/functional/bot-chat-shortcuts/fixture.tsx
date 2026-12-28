import '../../../src/index.css';
import { ChannelBrowser } from '@app/features/bot-profile/browser/chat-browser';
import { ChannelInputContainer } from '@app/features/channel/Input/ChannelInputContainer';
import { MobileSettingsProvider } from '@app/features/settings/context/mobile-settings';
import { macroLightTheme } from '@app/features/theme/themes/rox-light';
import { themeCssVars } from '@app/features/theme/utils/themeCssVars';
import { UserContextProvider } from '@core/context/user';
import { isTouchDevice } from '@core/mobile/isTouchDevice';
import type { AgentWithHarnessId } from '@queries/agents/agents';
import { agentKeys } from '@queries/agents/keys';
import { authKeys } from '@queries/auth/keys';
import { queryClient } from '@queries/client';
import { MemoryRouter, Route } from '@solidjs/router';
import { QueryClientProvider } from '@tanstack/solid-query';
import { render } from 'solid-js/web';

// The foot of a personal bot's chat: its shortcuts over the composer's column.
// `?width=<px>` sizes the pane; without it the pane fills the window.
const paneWidth = new URLSearchParams(location.search).get('width');

for (const [key, token] of Object.entries(themeCssVars(macroLightTheme)))
  document.documentElement.style.setProperty(key, token);
document.documentElement.dataset.themeLight = 'true';
document.documentElement.dataset.touchDevice = String(isTouchDevice());

const OWNER = 'macro|owner@example.com';
const BOT_ID = 'bot-1';
queryClient.setQueryData(authKeys.userInfo.queryKey, {
  id: OWNER,
  email: 'owner@example.com',
  authenticated: true,
});
const agent: AgentWithHarnessId = {
  bot: {
    id: BOT_ID,
    name: 'Assistant',
    handle: 'assistant',
    kind: 'owned',
    has_agent: true,
    owner: { type: 'user', user_id: OWNER },
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  instructions: '',
  harness: 'claude',
  is_coding: false,
  personal: true,
  mcp: { scope: 'owner_connections' },
  channel_scope: 'all',
  channel_ids: [],
};
queryClient.setQueryData(agentKeys.list.queryKey, [agent]);

function Fixture() {
  return (
    <div
      class="flex h-dvh flex-col justify-end bg-panel text-ink"
      style={{ width: paneWidth ? `${paneWidth}px` : '100%' }}
      data-testid="pane"
    >
      <ChannelBrowser botId={BOT_ID} />
      <ChannelInputContainer>
        <div
          class="macro-message-width h-12 rounded-full border border-edge"
          data-testid="composer"
        />
      </ChannelInputContainer>
    </div>
  );
}

const root = document.getElementById('root');
if (root)
  render(
    () => (
      <QueryClientProvider client={queryClient}>
        <UserContextProvider>
          <MobileSettingsProvider>
            <MemoryRouter>
              <Route path="*" component={Fixture} />
            </MemoryRouter>
          </MobileSettingsProvider>
        </UserContextProvider>
      </QueryClientProvider>
    ),
    root
  );
