import '../../../src/index.css';
import { MobileSettingsProvider } from '@app/features/settings/context/mobile-settings';
import {
  SettingsPage,
  SettingsSheetContext,
} from '@app/features/settings/primitives';
import { RecentTokens } from '@app/features/settings/RecentTokens';
import { ProfileHero } from '@app/features/settings/rox-account/ProfileHero';
import type { OverviewSnapshot } from '@app/features/settings/rox-account/types';
import { TokenUsage } from '@app/features/settings/TokenUsage';
import { DEFAULT_THEMES } from '@app/features/theme/constants';
import { applyTheme } from '@app/features/theme/utils/themeUtils';
import { setInterfaceLanguage } from '@app/lib/i18n';
import { EmailLinksContextProvider } from '@core/context/emailLinks';
import { UserContextProvider } from '@core/context/user';
import { authKeys } from '@queries/auth/keys';
import { queryClient } from '@queries/client';
import { Route, Router } from '@solidjs/router';
import { QueryClientProvider } from '@tanstack/solid-query';
import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';

const params = new URLSearchParams(window.location.search);
const phone = params.has('phone');

setInterfaceLanguage(params.get('lang') === 'ru' ? 'ru' : 'en');
const theme = params.get('theme') ?? 'Rox Light';
applyTheme(
  (
    DEFAULT_THEMES.find(({ id, name }) => id === theme || name === theme) ??
    DEFAULT_THEMES[0]
  ).id
);

// Everything else comes over HTTP, which the spec answers with invented data.
queryClient.setQueryData(authKeys.userInfo.queryKey, {
  authenticated: true,
  id: 'macro|anna@example.test',
  email: 'anna@example.test',
  permissions: [],
});

const OVERVIEW: OverviewSnapshot = {
  accountId: 'account-1',
  displayName: 'Anna',
  handle: 'anna',
  roxEmail: 'anna@example.test',
  profileVisibility: 'public',
  passkeyCount: 1,
  mailStatus: 'send_ready',
  storage: {
    quotaBytes: 1_000_000_000_000,
    usedPersonalBytes: 12_000_000_000,
    pilotPoolNote: false,
    teamUsedFromMyShareBytes: 0,
    freeBytes: 988_000_000_000,
  },
  inferenceKeySummary: { state: 'not_configured' },
  nextResetAt: null,
  needsSetup: false,
  showRoxEmail: true,
};

function Page() {
  const [opened, setOpened] = createSignal('');
  if (!params.has('card')) return <TokenUsage />;
  return (
    <SettingsPage title="Account">
      <ProfileHero
        overview={OVERVIEW}
        tokens={<RecentTokens />}
        onNavigateTab={setOpened}
      />
      <output>{opened()}</output>
    </SettingsPage>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing fixture root');
render(
  () => (
    <QueryClientProvider client={queryClient}>
      <UserContextProvider>
        <EmailLinksContextProvider>
          <MobileSettingsProvider>
            <Router>
              <Route
                path="*"
                component={() => (
                  <SettingsSheetContext.Provider value={phone}>
                    <main class="h-dvh bg-panel text-ink">
                      <Page />
                    </main>
                  </SettingsSheetContext.Provider>
                )}
              />
            </Router>
          </MobileSettingsProvider>
        </EmailLinksContextProvider>
      </UserContextProvider>
    </QueryClientProvider>
  ),
  root
);
