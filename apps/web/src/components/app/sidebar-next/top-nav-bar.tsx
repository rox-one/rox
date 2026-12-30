import { t } from '@app/lib/i18n';
import {
  appNavigationAttribute,
  hotkeyScopeNeutralAttribute,
} from '@core/dom-selectors';
import { interfaceScale } from '@core/util/interfaceScale';
import { createResizeObserver } from '@solid-primitives/resize-observer';
import { cn, SelectionLens } from '@ui';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  on,
  Show,
} from 'solid-js';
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
import { SearchRailButton } from './search-bar-button';
import { useNavItemGates } from './use-nav-item-gates';

/** Space between the parts of the menu, as `gap-1` at 100% scale. */
const MENU_GAP = 4;

/**
 * Where each section ends, in px from the list's start. The list also holds
 * the selection lens, which is no section.
 */
function itemEnds(list: HTMLElement): number[] {
  const start = list.getBoundingClientRect().left;
  return [...list.querySelectorAll(':scope > li')].map(
    (item) => item.getBoundingClientRect().right - start
  );
}

/**
 * The app navigation as a bar above the page, an alternative to `SidebarRail`.
 * Its sections stand in the middle of the window, whatever stands beside
 * them. Sections past the bar's width go to the More menu.
 */
export const TopNavBar = (props: {
  /** The bar is the window's top edge: it moves the window and leaves room for its buttons. */
  atWindowTop?: boolean;
}) => {
  const gates = useNavItemGates();
  const unread = useNavigationUnread();
  const frame = createNavFrame('top');
  const style = () => frame.style();
  const navItems = createMemo(() => visibleNavItems(gates()));

  // Both sides take the room of the wider one, so the middle of what is left
  // is the middle of the window, also when the sections fill the bar. The
  // observer ignores a change of padding, so the padding is inside.
  let start!: HTMLDivElement;
  let end!: HTMLDivElement;
  const [sideWidth, setSideWidth] = createSignal(0);
  createResizeObserver(
    () => [start, end],
    () => setSideWidth(Math.max(start.offsetWidth, end.offsetWidth))
  );
  const side = () => ({ 'min-width': `${sideWidth()}px` });

  let menu!: HTMLDivElement;
  let list!: HTMLUListElement;
  let rest!: HTMLDivElement;
  const [fitCount, setFitCount] = createSignal(Number.POSITIVE_INFINITY);
  const [navWidth, setNavWidth] = createSignal<string>();
  // Sections that don't fit keep their place in the list, out of sight, so
  // their widths stay known when the window grows again. The menu is as wide
  // as the sections in sight, or the hidden ones would push it off the middle.
  const measure = () => {
    if (!menu.isConnected) return;
    const room =
      menu.getBoundingClientRect().width -
      rest.getBoundingClientRect().width -
      MENU_GAP * interfaceScale();
    const ends = itemEnds(list);
    // Half a pixel of rounding is not an overflow.
    const past = ends.findIndex((end) => end > room + 0.5);
    const count = past === -1 ? ends.length : past;
    setFitCount(count);
    setNavWidth(`${ends[count - 1] ?? 0}px`);
  };
  createResizeObserver(() => [menu, list, rest], measure);
  // A new order keeps the list's width and still changes what fits.
  createEffect(on(navItems, () => queueMicrotask(measure), { defer: true }));

  return (
    <NavFrameContext.Provider value={frame}>
      <header
        {...hotkeyScopeNeutralAttribute}
        data-ui="top-nav-bar"
        data-nav-position="top"
        data-nav-labels={style().labels}
        data-nav-density={style().density}
        data-nav-look={style().look}
        data-icon-set={style().iconSet}
        data-isometric-look={
          style().iconSet === 'isometric' ? style().isometricLook : undefined
        }
        data-tauri-drag-region={props.atWindowTop ? '' : undefined}
        style={{
          height: props.atWindowTop
            ? `max(${scaled(frame.top().height)}, var(--title-bar-height))`
            : scaled(frame.top().height),
        }}
        class="theme-backdrop relative flex w-full shrink-0 items-center gap-2 overflow-hidden bg-[var(--color-rail-bg)]"
      >
        <div class="flex shrink-0" style={side()}>
          <div ref={start} class="w-max">
            <div
              class={cn(
                'flex items-center gap-1',
                props.atWindowTop ? 'pl-[var(--title-bar-inset)]' : 'pl-3'
              )}
            >
              <BrandButton />
              <SidebarRailCreateButton />
              <SearchRailButton />
            </div>
          </div>
        </div>

        <div
          ref={menu}
          data-nav-middle
          class="flex min-w-0 flex-1 items-center justify-center gap-1"
        >
          <nav
            style={{ width: navWidth() }}
            {...appNavigationAttribute}
            aria-label={t('nav.navigation')}
            class={cn(
              'shrink-0 overflow-hidden',
              navSectionsClass(style().look)
            )}
          >
            <ul
              ref={list}
              data-lens-group
              class="relative flex w-max items-center gap-1"
            >
              <SelectionLens />
              <For each={navItems()}>
                {(item, index) => (
                  <li
                    class={cn(
                      'flex shrink-0',
                      index() >= fitCount() && 'invisible'
                    )}
                    inert={index() >= fitCount()}
                  >
                    <NavSection item={item} unread={unread} />
                  </li>
                )}
              </For>
            </ul>
          </nav>
          <div ref={rest} class="flex shrink-0 items-center gap-1">
            <MoreMenu
              gates={gates()}
              overflowItems={navItems().slice(fitCount())}
            />
            <ExtensionPanels />
            <Show when={style().utilities === 'sections'}>
              <FooterActions />
            </Show>
          </div>
        </div>

        <div class="flex shrink-0 justify-end" style={side()}>
          <div ref={end} class="flex w-max items-center pr-3">
            <Show when={style().utilities === 'edge'}>
              <FooterActions />
            </Show>
          </div>
        </div>
      </header>
    </NavFrameContext.Provider>
  );
};
