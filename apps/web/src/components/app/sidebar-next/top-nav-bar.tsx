import { t } from '@app/lib/i18n';
import {
  appNavigationAttribute,
  hotkeyScopeNeutralAttribute,
} from '@core/dom-selectors';
import { createResizeObserver } from '@solid-primitives/resize-observer';
import { cn } from '@ui';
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

/** How many of the list's items end before `edge`, in viewport px. */
function itemsBefore(list: HTMLElement, edge: number): number {
  const past = [...list.children].findIndex(
    // Half a pixel of rounding is not an overflow.
    (item) => item.getBoundingClientRect().right > edge + 0.5
  );
  return past === -1 ? list.children.length : past;
}

/**
 * The app navigation as a bar above the page, an alternative to `SidebarRail`.
 * Its sections stand in the middle of the window, or at its start, as the
 * person chose. Sections past the bar's width go to the More menu.
 */
export const TopNavBar = (props: {
  /** The bar is the window's top edge: it moves the window and leaves room for its buttons. */
  atWindowTop?: boolean;
}) => {
  const gates = useNavItemGates();
  const unread = useNavigationUnread();
  const frame = createNavFrame('top');
  const style = () => frame.style();
  const centered = () => style().align === 'center';
  const navItems = createMemo(() => visibleNavItems(gates()));

  let nav!: HTMLElement;
  let list!: HTMLUListElement;
  const [fitCount, setFitCount] = createSignal(Number.POSITIVE_INFINITY);
  // Sections that don't fit keep their place in the list, out of sight, so
  // their widths stay known when the window grows again.
  const measure = () => {
    if (!nav.isConnected) return;
    setFitCount(itemsBefore(list, nav.getBoundingClientRect().right));
  };
  createResizeObserver(() => [nav, list], measure);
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
        data-tauri-drag-region={props.atWindowTop ? '' : undefined}
        style={{
          height: props.atWindowTop
            ? `max(${scaled(frame.top().height)}, var(--title-bar-height))`
            : scaled(frame.top().height),
        }}
        class={cn(
          'theme-backdrop relative flex w-full shrink-0 items-center gap-2 overflow-hidden bg-[var(--color-rail-bg)] px-3',
          props.atWindowTop && 'pl-[var(--title-bar-inset)]'
        )}
      >
        <div
          class={cn(
            'flex shrink-0 items-center gap-1',
            // Equal sides put the sections in the middle of the window.
            centered() && 'grow basis-0'
          )}
        >
          <BrandButton />
          <SidebarRailCreateButton />
          <SearchRailButton />
        </div>

        <div
          class={cn('flex min-w-0 items-center gap-1', !centered() && 'flex-1')}
        >
          <nav
            ref={nav}
            {...appNavigationAttribute}
            aria-label={t('nav.navigation')}
            class={cn(
              'min-w-0 overflow-hidden',
              navSectionsClass(style().look)
            )}
          >
            <ul ref={list} class="flex w-max items-center gap-1">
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
          <MoreMenu
            gates={gates()}
            overflowItems={navItems().slice(fitCount())}
          />
          <ExtensionPanels />
          <Show when={style().utilities === 'sections'}>
            <FooterActions />
          </Show>
        </div>

        <div
          class={cn(
            'flex shrink-0 items-center justify-end',
            centered() && 'grow basis-0'
          )}
        >
          <Show when={style().utilities === 'edge'}>
            <FooterActions />
          </Show>
        </div>
      </header>
    </NavFrameContext.Provider>
  );
};
