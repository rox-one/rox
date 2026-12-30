import { createMenuOpen } from '@app/features/command/Launcher';
import { openDailyBrief } from '@app/features/daily-brief/open-daily-brief';
import {
  canUseWorkspaceLayouts,
  openWorkspaceLayouts,
} from '@app/features/workspace-layouts/open-workspace-layouts';
import { useAnalytics } from '@app/lib/analytics/analytics-context';
import { t } from '@app/lib/i18n';
import { globalSplitManager } from '@app/signal/splitLayout';
import {
  navigateToSidebarView,
  sidebarContent,
} from '@components/app/app-sidebar/sidebar';
import { useSplitLayout } from '@components/app/split-layout/layout';
import { TOKENS } from '@core/hotkey/tokens';
import { fireAndForget } from '@core/util/fireAndForget';
import DotsThreeIcon from '@icon/system/regular/dots-three.svg';
import { Dropdown } from '@ui';
import { createEffect, createSignal, For, on, Show } from 'solid-js';
import { CustomizeSidebarModal } from './customize-sidebar-modal';
import { useGoToKey } from './go-to-key';
import { isNavItemActive } from './nav-active';
import {
  NavButtonContent,
  NavShortcut,
  navButton,
  navMenuPlacement,
  navTooltipPlacement,
} from './nav-button';
import { useNavFrame } from './nav-frame';
import { NavGlyph } from './nav-glyph';
import {
  moreMenuItems,
  type NavItemGates,
  type SidebarNextMenuItem,
} from './nav-items';

export type MoreMenuProps = {
  gates: NavItemGates;
  /** Items that don't fit the navigation, listed before hidden ones. */
  overflowItems: SidebarNextMenuItem[];
};

function navigateToItem(
  item: SidebarNextMenuItem,
  openWithSplit: ReturnType<typeof useSplitLayout>['openWithSplit'],
  analytics: ReturnType<typeof useAnalytics>,
  shiftKey: boolean
) {
  analytics.track('sidebar_click', { view: item.id });
  navigateToSidebarView({
    viewId: item.id,
    params: item.params,
    search: item.search,
    shiftKey,
    openWithSplit,
    referredFrom: 'sidebar',
  });
  globalSplitManager()?.returnFocus();
}

/**
 * The "More" menu button after the main nav's sections.
 * Lists items that don't fit, hidden items and Scheduling, and opens the
 * workspace layouts and Customize sidebar dialogs.
 */
export function MoreMenu(props: MoreMenuProps) {
  const [customizeSidebarOpen, setCustomizeSidebarOpen] = createSignal(false);
  const [menuOpen, setMenuOpen] = createSignal(false);
  // C works while this menu is open, and a menu sits above a dialog.
  createEffect(
    on(createMenuOpen, (open) => open && setMenuOpen(false), { defer: true })
  );
  const frame = useNavFrame();
  const shortcut = useGoToKey({
    hotkey: '.',
    hotkeyToken: TOKENS.sidebar.goTo.more,
    description: () => t('nav.goTo', { label: t('nav.more') }),
    icon: DotsThreeIcon,
    run: () => setMenuOpen(true),
  });
  const analytics = useAnalytics();
  const layout = useSplitLayout();
  const preloadItem = (item: SidebarNextMenuItem) =>
    layout.preloadContent(sidebarContent(item.id, item.params));
  const iconSize = () =>
    frame.position === 'top' ? frame.top().icon : frame.left().icon;
  const menuItems = () => [
    ...props.overflowItems,
    ...moreMenuItems(props.gates),
  ];

  // A section moved in here still has to show where the person is.
  const holdsActive = () => menuItems().some(isNavItemActive);

  // Capture shift key before onSelect fires (which omits the event)
  let shiftHeld = false;
  const captureSplitIntent = (event: PointerEvent | KeyboardEvent) => {
    shiftHeld = event.shiftKey;
  };

  return (
    <>
      <Dropdown
        placement={navMenuPlacement(frame, 'start')}
        gutter={6}
        open={menuOpen()}
        onOpenChange={setMenuOpen}
      >
        <Dropdown.Trigger
          aria-label={t('nav.more')}
          {...navButton(frame, { action: true, active: holdsActive() })}
          tooltip={{
            content: t('nav.moreOptions'),
            placement: navTooltipPlacement(frame),
            hotkey: shortcut,
          }}
          data-sidebar-next-item="more"
        >
          <NavButtonContent
            frame={frame}
            action
            caption={t('nav.more')}
            shortcut={shortcut}
            glyph={
              <NavGlyph
                icon={DotsThreeIcon}
                itemId="more"
                iconSet={frame.style().iconSet}
                isometricLook={frame.style().isometricLook}
                size={iconSize()}
              />
            }
          />
        </Dropdown.Trigger>
        <Dropdown.Content class="min-w-[14rem]">
          <Show when={menuItems().length > 0}>
            <Dropdown.Group>
              <For each={menuItems()}>
                {(item) => (
                  <Dropdown.Item
                    class="gap-2"
                    onMouseEnter={() => preloadItem(item)}
                    onFocus={() => preloadItem(item)}
                    onPointerDown={captureSplitIntent}
                    onKeyDown={captureSplitIntent}
                    onSelect={() =>
                      navigateToItem(
                        item,
                        layout.openWithSplit,
                        analytics,
                        shiftHeld
                      )
                    }
                  >
                    <NavGlyph
                      icon={item.icon}
                      itemId={item.id}
                      iconSet={frame.style().iconSet}
                      isometricLook={frame.style().isometricLook}
                      class="size-4 text-ink-muted"
                    />
                    <span class="flex-1 truncate text-ink">{item.label}</span>
                    <Show when={item.hotkeyToken}>
                      {(token) => (
                        <NavShortcut
                          tokens={[TOKENS.sidebar.goToLeader, token()]}
                        />
                      )}
                    </Show>
                  </Dropdown.Item>
                )}
              </For>
            </Dropdown.Group>
          </Show>

          <Dropdown.Group>
            <Dropdown.Item
              onSelect={() =>
                fireAndForget(openDailyBrief('menu'), 'daily-brief')
              }
            >
              <span class="flex-1 truncate text-ink">
                {t('dailyBrief.open')}
              </span>
            </Dropdown.Item>
            <Show when={canUseWorkspaceLayouts()}>
              <Dropdown.Item
                onSelect={() =>
                  fireAndForget(openWorkspaceLayouts(), 'workspace-layouts')
                }
              >
                <span class="flex-1 truncate text-ink">
                  {t('workspaceLayouts.title')}
                </span>
              </Dropdown.Item>
            </Show>
            <Dropdown.Item onSelect={() => setCustomizeSidebarOpen(true)}>
              <span class="flex-1 truncate text-ink">
                {t('nav.customizeSidebar')}
              </span>
            </Dropdown.Item>
          </Dropdown.Group>
        </Dropdown.Content>
      </Dropdown>

      <CustomizeSidebarModal
        gates={props.gates}
        open={customizeSidebarOpen()}
        onOpenChange={setCustomizeSidebarOpen}
      />
    </>
  );
}
