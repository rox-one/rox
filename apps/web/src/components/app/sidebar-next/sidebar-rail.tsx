import { t } from '@app/lib/i18n';
import {
  appNavigationAttribute,
  hotkeyScopeNeutralAttribute,
} from '@core/dom-selectors';
import { interfaceScale } from '@core/util/interfaceScale';
import { createResizeObserver } from '@solid-primitives/resize-observer';
import { cn, SelectionLens } from '@ui';
import { createMemo, createSignal, For } from 'solid-js';
import { useNavigationUnread } from '../use-navigation-unread';
import { BrandButton } from './brand-button';
import { SidebarRailCreateButton } from './create-button';
import { scaled } from './density-config';
import { ExtensionPanels } from './extension-panels';
import { FooterActions } from './footer-actions';
import { MoreMenu } from './more-menu';
import { navSectionsClass } from './nav-button';
import { createNavFrame, NavFrameContext } from './nav-frame';
import { visibleNavItems } from './nav-items';
import { NavSection } from './nav-section';
import { fitRailSections } from './rail-fit';
import { SearchRailButton } from './search-bar-button';
import { useNavItemGates } from './use-nav-item-gates';

/**
 * The app sidebar: a column beside the page, by default of icons alone with
 * their names in tooltips. Names under or beside the icons, sizes and looks
 * are the person's choice (Settings, Appearance).
 *
 * There is no slim mode or hover-peek overlay. `cmd+.` toggles navigation in
 * the active workspace. The `r`-prefixed nav shortcuts are registered by
 * `GoToHotkeys`, which `Layout` mounts separately. Each button's tooltip
 * carries its shortcut, and after `r` is pressed each button shows its
 * destination key in a corner badge.
 *
 * In a low window the section buttons shrink, and those that still don't fit
 * move into the More menu, so the rail never cuts one in half.
 */
export const SidebarRail = () => {
  const gates = useNavItemGates();
  const unread = useNavigationUnread();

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
        data-isometric-look={
          style().iconSet === 'isometric' ? style().isometricLook : undefined
        }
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
            data-lens-group
            class={cn(
              'relative flex w-full flex-col items-center',
              navSectionsClass(style().look)
            )}
            style={{ gap: scaled(frame.sections().gap) }}
          >
            <SelectionLens />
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

        <ExtensionPanels />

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
