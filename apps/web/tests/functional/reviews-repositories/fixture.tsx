// The real Reviews view and its queries in one pane. The split shell around it
// is replaced, and the spec serves the network.
import '../../../src/index.css';
import { CreateContextProvider } from '@app/features/command/context/create-context';
import { ReviewsView } from '@app/features/reviews-view/reviews-view';
import { applyTheme } from '@app/features/theme/utils/themeUtils';
import { AnalyticsContextProvider } from '@app/lib/analytics/analytics-context';
import { PosthogProvider } from '@app/lib/analytics/posthog';
import {
  createMemoryHistory,
  createMemoryPaneStore,
  createSplitRouter,
} from '@app/lib/split-router';
import { SplitRouterProvider } from '@app/lib/split-router/solid/context';
import { PaneScope } from '@app/lib/split-router/solid/pane-scope';
import { reviewsPrRoute, reviewsSplitRoute } from '@app/routes/routes';
import { setGlobalSplitManager } from '@app/signal/splitLayout';
import { GlobalAppStateProvider } from '@components/app/GlobalAppState';
import { ItemDndProvider } from '@components/app/ItemDragAndDrop';
import {
  SplitLayoutContext,
  SplitPanelContext,
  type SplitPanelContextType,
} from '@components/app/split-layout/context';
import type {
  SplitHandle,
  SplitManager,
} from '@components/app/split-layout/layoutManager';
import { EmailLinksContextProvider } from '@core/context/emailLinks';
import { UserContextProvider } from '@core/context/user';
import {
  attachGlobalDOMScope,
  useHotKeyRoot,
  useHotkeyDOMScope,
} from '@core/hotkey/hotkeys';
import type { BlockOrchestrator } from '@core/orchestrator';
import { fireAndForget } from '@core/util/fireAndForget';
import type { NotificationSource } from '@notifications';
import { TagSetsProvider } from '@property/tags/tag-sets-context';
import { queryClient } from '@queries/client';
import { MutationUndoProvider } from '@queries/undo';
import { MemoryRouter, Route } from '@solidjs/router';
import { QueryClientProvider } from '@tanstack/solid-query';
import { createRoot } from 'solid-js';
import { render } from 'solid-js/web';

// `?theme=light` draws the light theme; dark is the default.
const search = new URLSearchParams(location.search);
applyTheme(search.get('theme') === 'light' ? 'Macro Light' : 'Macro Dark');

// The view reads only these parts of the split shell and the notification feed.
const manager: Partial<SplitManager> = {
  registerOpenViews: () => () => {},
  findOpenView: () => undefined,
  returnFocus: () => {},
  splits: () => [],
  getSplitByContent: () => undefined,
  canAppendSplit: () => false,
  getVisibleSplitCount: () => 1,
  canSplit: () => false,
  canSwapSplit: () => false,
  createPopoverSplit: () => undefined,
  activeSplitId: () => undefined,
};
const handle: Partial<SplitHandle> = {
  content: () => ({ type: 'component', id: 'reviews' }),
  currentEntryState: () => undefined,
  registerEntryStateCaptor: () => () => {},
  setDisplayName: () => {},
  canGoBack: () => false,
  canGoForward: () => false,
  isSpotLight: () => false,
  displayName: () => 'Reviews',
  registerContentChangeListener: () => () => {},
  isFirst: () => true,
};
const notifications: Partial<NotificationSource> = {
  notificationsByEntity: () => ({}),
  mutedEntities: () => [],
  mutePreferences: () => new Map(),
  _notificationsQuery: {
    isStarted: false,
  } as NotificationSource['_notificationsQuery'],
};

const router = createRoot(() =>
  createSplitRouter({
    routes: {
      definitions: [{ ...reviewsSplitRoute, children: [reviewsPrRoute] }],
      defaultRoute: () => ({
        matches: [{ id: reviewsSplitRoute.id, params: {} }],
      }),
    },
    history: createMemoryHistory('/reviews'),
    paneStore: createMemoryPaneStore(),
    policy: {
      placeNewPane: () => ({ insertAt: 0 }),
      closeAction: () => ({ type: 'keep' }),
      activate: () => {},
    },
  })
);

function ReviewsFixture() {
  useHotKeyRoot();
  const [attachSplit, scopeId] = useHotkeyDOMScope('reviews-split');
  const panel: Partial<SplitPanelContextType> = {
    handle: handle as SplitHandle,
    splitHotkeyScope: scopeId,
    isPanelActive: () => true,
    replaceOwnedSlot: (_name, factory) => factory(),
    panelRef: () => null,
  };
  return (
    <div ref={(element) => attachGlobalDOMScope(element)}>
      <div
        ref={attachSplit}
        tabIndex={-1}
        class="flex h-dvh flex-col bg-panel text-ink"
      >
        <QueryClientProvider client={queryClient}>
          <AnalyticsContextProvider>
            <PosthogProvider>
              <UserContextProvider>
                <EmailLinksContextProvider>
                  <GlobalAppStateProvider
                    notificationSource={notifications as NotificationSource}
                    blockOrchestrator={{} as BlockOrchestrator}
                  >
                    <SplitRouterProvider router={router}>
                      <PaneScope pane={router.panes()[0]!}>
                        <SplitLayoutContext.Provider
                          value={{ manager: manager as SplitManager }}
                        >
                          <SplitPanelContext.Provider
                            value={panel as SplitPanelContextType}
                          >
                            <MutationUndoProvider>
                              <TagSetsProvider tagSets={() => []}>
                                <CreateContextProvider
                                  focusedPaneId={() => undefined}
                                >
                                  <ItemDndProvider>
                                    <ReviewsView />
                                  </ItemDndProvider>
                                </CreateContextProvider>
                              </TagSetsProvider>
                            </MutationUndoProvider>
                          </SplitPanelContext.Provider>
                        </SplitLayoutContext.Provider>
                      </PaneScope>
                    </SplitRouterProvider>
                  </GlobalAppStateProvider>
                </EmailLinksContextProvider>
              </UserContextProvider>
            </PosthogProvider>
          </AnalyticsContextProvider>
        </QueryClientProvider>
      </div>
    </div>
  );
}

async function mount() {
  setGlobalSplitManager(manager as SplitManager);
  await router.ready;
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing fixture root');
  render(
    () => (
      <MemoryRouter>
        <Route path="*" component={ReviewsFixture} />
      </MemoryRouter>
    ),
    root
  );
}
fireAndForget(mount(), 'reviews fixture');
