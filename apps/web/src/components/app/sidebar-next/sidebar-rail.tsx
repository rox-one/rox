import { useFeatureFlag } from '@app/lib/analytics/posthog';
import { useOptionalExtensionHost } from '@app/lib/extension-host/context/extension-host-context';
import { openExtensionPanel } from '@app/lib/extension-host/extension-host';
import type { RegistryRow } from '@app/lib/extension-host/primitives/registries';
import { RAIL_PANEL_ICONS } from '@app/lib/extension-host/rail-icons.generated';
import { t } from '@app/lib/i18n';
import { globalSplitManager } from '@app/signal/splitLayout';
import { enableExtensionSurfacesV2 } from '@core/constant/featureFlags';
import {
  appNavigationAttribute,
  hotkeyScopeNeutralAttribute,
} from '@core/dom-selectors';
import { interfaceScale } from '@core/util/interfaceScale';
import DotsThreeIcon from '@icon/system/regular/dots-three.svg';
import PuzzlePieceIcon from '@icon/system/regular/puzzle-piece.svg';
import { createResizeObserver } from '@solid-primitives/resize-observer';
import { Button, cn, Dropdown } from '@ui';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { useNavigationUnread } from '../use-navigation-unread';
import { BrandButton } from './brand-button';
import { SidebarRailCreateButton } from './create-button';
import { scaled } from './density-config';
import { FooterActions } from './footer-actions';
import { MoreMenu } from './more-menu';
import {
  NavButtonContent,
  navButton,
  navSectionsClass,
  navTooltipPlacement,
} from './nav-button';
import { createNavFrame, NavFrameContext, useNavFrame } from './nav-frame';
import type { NavIcon } from './nav-glyph';
import { visibleNavItems } from './nav-items';
import { NavSection } from './nav-section';
import { fitRailSections, railExtensionZone } from './rail-fit';
import { SearchRailButton } from './search-bar-button';
import { useNavItemGates } from './use-nav-item-gates';

type RailPanelRow = RegistryRow<'panel'>;

function railExtensionIcon(name: string | undefined): NavIcon {
  return (name && RAIL_PANEL_ICONS[name]) || PuzzlePieceIcon;
}

function railPanelTitle(row: RailPanelRow): string {
  return t(
    `${row.namespace}.${row.contribution.titleKey}` as Parameters<typeof t>[0]
  );
}

function openRailPanel(row: RailPanelRow) {
  openExtensionPanel(row.packageId, row.contribution.id);
  globalSplitManager()?.returnFocus();
}

function isRailPanelActive(row: RailPanelRow): boolean {
  const active = globalSplitManager()?.activeSplit()?.content();
  return (
    active?.type === 'component' &&
    active.id === 'extension-view' &&
    active.params?.extension === row.packageId &&
    active.params?.view === row.contribution.id
  );
}

function ExtensionRailButton(props: { row: RailPanelRow }) {
  const frame = useNavFrame();
  const title = () => railPanelTitle(props.row);
  return (
    <li class="flex w-full">
      <Button
        aria-label={title()}
        {...navButton(frame, {
          active: isRailPanelActive(props.row),
          action: true,
        })}
        tooltip={{ content: title(), placement: navTooltipPlacement(frame) }}
        data-sidebar-extension-item={props.row.key}
        onClick={() => openRailPanel(props.row)}
      >
        <NavButtonContent
          frame={frame}
          action
          caption={title()}
          glyph={
            <Dynamic
              component={railExtensionIcon(props.row.contribution.icon)}
              aria-hidden="true"
              style={{
                width: scaled(frame.left().icon),
                height: scaled(frame.left().icon),
              }}
            />
          }
        />
      </Button>
    </li>
  );
}

/** Extension panels past the rail's limit, in a menu of the zone's own. */
function ExtensionRailOverflow(props: { rows: readonly RailPanelRow[] }) {
  const frame = useNavFrame();
  return (
    <li class="flex w-full">
      <Dropdown placement="right-start" gutter={6}>
        <Dropdown.Trigger
          aria-label={t('nav.moreOptions')}
          {...navButton(frame, { action: true })}
          tooltip={{
            content: t('nav.moreOptions'),
            placement: navTooltipPlacement(frame),
          }}
          data-sidebar-extension-overflow
        >
          <NavButtonContent
            frame={frame}
            action
            caption={t('nav.moreOptions')}
            glyph={<DotsThreeIcon class="size-5" />}
          />
        </Dropdown.Trigger>
        <Dropdown.Content class="min-w-[14rem]">
          <Dropdown.Group>
            <For each={props.rows}>
              {(row) => (
                <Dropdown.Item
                  class="gap-2"
                  data-sidebar-extension-item={row.key}
                  onSelect={() => openRailPanel(row)}
                >
                  <Dynamic
                    component={railExtensionIcon(row.contribution.icon)}
                    class="size-4 shrink-0 text-ink-muted"
                  />
                  <span class="flex-1 truncate text-ink">
                    {railPanelTitle(row)}
                  </span>
                </Dropdown.Item>
              )}
            </For>
          </Dropdown.Group>
        </Dropdown.Content>
      </Dropdown>
    </li>
  );
}

/**
 * The app sidebar: a column beside the page, by default of icons alone with
 * their names in tooltips. Names under or beside the icons, sizes and looks
 * are the person's choice (Settings, Appearance).
 *
 * There is no slim mode or hover-peek overlay. `cmd+.` toggles navigation in
 * the active workspace. The `g`-prefixed nav shortcuts are registered by
 * `GoToHotkeys`, which `Layout` mounts separately. Each button's tooltip
 * carries its shortcut, and after `g` is pressed each button shows its
 * destination key in a corner badge.
 *
 * In a low window the section buttons shrink, and those that still don't fit
 * move into the More menu, so the rail never cuts one in half.
 */
export const SidebarRail = () => {
  const gates = useNavItemGates();
  const unread = useNavigationUnread();
  const extensionHost = useOptionalExtensionHost();
  const surfacesFlag = useFeatureFlag(enableExtensionSurfacesV2);
  const railExtensionPanels = () =>
    (extensionHost?.registries.rows('panel') ?? []).filter(
      (row) => row.contribution.placement === 'rail'
    );
  // With surfaces v2 the host fixes the zone: order by key, at most four,
  // the rest in the zone's own menu so they never push nav items into More.
  const extensionZone = createMemo(() =>
    surfacesFlag().enabled
      ? railExtensionZone(railExtensionPanels())
      : { rail: railExtensionPanels(), overflow: [] }
  );

  // Memoized so a fit change only re-slices: Home is rebuilt on every call,
  // and a new object would remount its button.
  const navItems = createMemo(() => visibleNavItems(gates()));

  // The nav and the spacer under More share the rail's free height: the
  // spacer (flex-basis 0) only takes what the nav leaves, and an overflowing
  // nav shrinks to what is left. Their sum is the room for nav buttons however
  // many are shown, so re-measure when either resizes (window height, footer
  // buttons appearing).
  let nav: HTMLElement | undefined;
  let spacer: HTMLDivElement | undefined;
  const [railRoom, setRailRoom] = createSignal(Number.POSITIVE_INFINITY);
  createResizeObserver(
    () => [nav, spacer],
    () => {
      if (!nav || !spacer) return;
      const room =
        nav.getBoundingClientRect().height +
        spacer.getBoundingClientRect().height;
      setRailRoom(room / interfaceScale());
    }
  );
  const frame = createNavFrame(
    'left',
    (spec) => fitRailSections(railRoom(), navItems().length, spec).spec
  );
  const style = () => frame.style();
  const fitCount = createMemo(
    () => fitRailSections(railRoom(), navItems().length, frame.left()).count
  );

  return (
    <NavFrameContext.Provider value={frame}>
      <div
        {...hotkeyScopeNeutralAttribute}
        data-ui="sidebar-rail"
        data-nav-position="left"
        data-nav-labels={style().labels}
        data-nav-density={style().density}
        data-nav-look={style().look}
        data-icon-set={style().iconSet}
        style={{ width: scaled(frame.left().width) }}
        class="theme-backdrop relative flex h-full shrink-0 flex-col items-center overflow-hidden bg-[var(--color-rail-bg)] px-1 pt-2 pb-3"
      >
        <div
          class="flex w-full shrink-0 flex-col items-center"
          style={{ gap: scaled(frame.left().gap) }}
        >
          <BrandButton />
          <SidebarRailCreateButton />
          <SearchRailButton />
        </div>

        <nav
          ref={nav}
          {...appNavigationAttribute}
          aria-label={t('nav.navigation')}
          class="min-h-0 w-full overflow-y-auto pt-3 [scrollbar-width:none]"
        >
          <ul
            class={cn(
              'flex w-full flex-col items-center',
              navSectionsClass(style().look)
            )}
            style={{ gap: scaled(frame.sections().gap) }}
          >
            <For each={navItems().slice(0, fitCount())}>
              {(item) => (
                <li class="flex w-full justify-center">
                  <NavSection item={item} unread={unread} />
                </li>
              )}
            </For>
          </ul>
        </nav>

        <MoreMenu
          gates={gates()}
          overflowItems={navItems().slice(fitCount())}
        />

        <Show when={railExtensionPanels().length > 0}>
          <ul
            class="flex w-full shrink-0 flex-col items-center gap-1 pt-1"
            data-sidebar-extension-rail
          >
            <For each={extensionZone().rail}>
              {(row) => <ExtensionRailButton row={row} />}
            </For>
            <Show when={extensionZone().overflow.length > 0}>
              <ExtensionRailOverflow rows={extensionZone().overflow} />
            </Show>
          </ul>
        </Show>

        <div
          ref={spacer}
          class={cn(
            'min-h-0 flex-1',
            // Last, so the actions follow the sections instead of the edge.
            style().utilities === 'sections' && 'order-last'
          )}
        />

        <FooterActions />
      </div>
    </NavFrameContext.Provider>
  );
};
