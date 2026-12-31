import '../../../src/index.css';
import { MobileSettingsProvider } from '@app/features/settings/context/mobile-settings';
import { macroDarkTheme } from '@app/features/theme/themes/rox-dark';
import { macroLightTheme } from '@app/features/theme/themes/rox-light';
import { applyTheme } from '@app/features/theme/utils/themeUtils';
import { AnalyticsContextProvider } from '@app/lib/analytics/analytics-context';
import { PosthogProvider } from '@app/lib/analytics/posthog';
import {
  DEFAULT_LANGUAGE,
  isLanguage,
  setInterfaceLanguage,
} from '@app/lib/i18n';
import {
  createMemoryHistory,
  createMemoryPaneStore,
  createSplitRouter,
  defineRoute,
  SplitRouter,
} from '@app/lib/split-router';
import { createTestPolicy } from '@app/lib/split-router/tests/fixtures';
import { setGlobalSplitManager } from '@app/signal/splitLayout';
import { NavigationLayout } from '@components/app/sidebar-next/navigation-layout';
import { TopNavBar } from '@components/app/sidebar-next/top-nav-bar';
import {
  SidebarPrefsProvider,
  type SidebarStyle,
  useSidebarPrefs,
} from '@components/app/sidebar-next/use-sidebar-prefs';
import type {
  SplitContent,
  SplitHandle,
  SplitId,
  SplitManager,
  SplitState,
} from '@components/app/split-layout/layoutManager';
import { ChannelDirectoryProvider } from '@core/context/channels';
import { UserContextProvider } from '@core/context/user';
import { staticChannelDirectory } from '@queries/channel/directory';
import { queryClient } from '@queries/client';
import { MemoryRouter, Route } from '@solidjs/router';
import { QueryClientProvider } from '@tanstack/solid-query';
import { createSignal, type ParentProps } from 'solid-js';
import { render } from 'solid-js/web';

const params = new URLSearchParams(window.location.search);
const top = params.has('top');
const [atWindowTop, setAtWindowTop] = createSignal(false);
const topBar = params.has('broken')
  ? () => {
      throw new Error('The top bar is broken');
    }
  : () => <TopNavBar atWindowTop={atWindowTop()} />;

const [content, setContent] = createSignal<SplitContent>({
  type: 'component',
  id: 'home',
});
const id = 'fixture' as SplitId;
const split: Partial<SplitHandle> = { id, content };
// Navigation changes the selected destination while the fixture stays mounted.
const state: SplitState = {
  id,
  get content() {
    return content();
  },
  mount: {
    kind: 'component',
    name: 'home',
    element: () => null,
    meta: {},
    updateMeta: () => {},
  },
  referredFrom: null,
  lastNavigationSource: null,
};
const manager: Partial<SplitManager> = {
  activeSplit: () => split as SplitHandle,
  splits: () => [state],
  returnFocus: () => {},
  preloadContent: () => {},
  openWithSplit: (next) => {
    setContent(next);
    return { status: 'opened', split: split as SplitHandle };
  },
};
setGlobalSplitManager(manager as SplitManager);

/** The look under test; without one, what a new person gets. */
function Preferences(props: ParentProps) {
  const { setSidebarStyle } = useSidebarPrefs();
  setSidebarStyle(
    JSON.parse(params.get('look') ?? '{}') as Partial<SidebarStyle>
  );
  return props.children;
}

function NavigationFixture() {
  const router = createSplitRouter({
    routes: {
      definitions: [defineRoute({ id: 'home', path: 'home' })],
      defaultRoute: () => ({ matches: [{ id: 'home', params: {} }] }),
    },
    history: createMemoryHistory('/home'),
    paneStore: createMemoryPaneStore(),
    policy: createTestPolicy().policy,
  });
  return (
    <SplitRouter.Root router={router}>
      <div class="flex h-dvh flex-col">
        <NavigationLayout visible top={top} topBar={topBar}>
          <main class="min-w-0 flex-1 p-2">
            <div class="size-full rounded-xl border border-edge-muted bg-panel" />
          </main>
        </NavigationLayout>
      </div>
      <button
        type="button"
        class="absolute bottom-0"
        onClick={() => setAtWindowTop((above) => !above)}
      >
        Move window tabs
      </button>
      <output class="sr-only">{content().id}</output>
    </SplitRouter.Root>
  );
}

const language = params.get('lang');
setInterfaceLanguage(isLanguage(language) ? language : DEFAULT_LANGUAGE);
applyTheme(
  params.get('theme') === 'dark' ? macroDarkTheme.id : macroLightTheme.id
);

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AnalyticsContextProvider>
        <PosthogProvider>
          <UserContextProvider>
            <SidebarPrefsProvider>
              <Preferences>
                <MobileSettingsProvider>
                  <ChannelDirectoryProvider
                    directory={staticChannelDirectory(() => [])}
                  >
                    <NavigationFixture />
                  </ChannelDirectoryProvider>
                </MobileSettingsProvider>
              </Preferences>
            </SidebarPrefsProvider>
          </UserContextProvider>
        </PosthogProvider>
      </AnalyticsContextProvider>
    </QueryClientProvider>
  );
}

render(
  () => (
    <MemoryRouter>
      <Route path="*" component={App} />
    </MemoryRouter>
  ),
  document.getElementById('root')!
);
