import {
  leftNavSpec,
  scaled,
  topItemHeight,
  topNavSpec,
} from '@components/app/sidebar-next/density-config';
import {
  navLabelsClass,
  navLookClass,
  navSectionsClass,
} from '@components/app/sidebar-next/nav-button';
import { NavGlyph } from '@components/app/sidebar-next/nav-glyph';
import {
  SIDEBAR_NEXT_NAV_ITEMS,
  type SidebarNextNavItem,
} from '@components/app/sidebar-next/nav-items';
import type { SidebarStyle } from '@components/app/sidebar-next/use-sidebar-prefs';
import { cn } from '@ui';
import { For, Show } from 'solid-js';

/** The preview's size against the real navigation's. */
const PREVIEW_SCALE = 0.5;

const preview = (px: number) => scaled(px * PREVIEW_SCALE);

const PREVIEW_ITEMS: readonly SidebarNextNavItem[] =
  SIDEBAR_NEXT_NAV_ITEMS.filter((item) =>
    ['home', 'mail', 'tasks', 'calendar'].includes(item.id)
  );

function PreviewItem(props: {
  item: SidebarNextNavItem;
  active: boolean;
  style: SidebarStyle;
}) {
  const isTop = () => props.style.position === 'top';
  const spec = () =>
    isTop() ? topNavSpec(props.style) : leftNavSpec(props.style);
  const height = () =>
    isTop()
      ? topItemHeight(topNavSpec(props.style))
      : leftNavSpec(props.style).itemSize;
  return (
    <span
      class={cn(
        'flex items-center overflow-hidden',
        navLabelsClass(props.style.labels),
        navLookClass(props.style.look, { active: props.active }),
        !isTop() && 'w-full',
        !isTop() && props.style.labels === 'beside'
          ? 'justify-start'
          : 'justify-center'
      )}
      style={{
        height: preview(height()),
        gap: preview(spec().labelGap),
        'padding-inline': preview(props.style.labels === 'beside' ? 9 : 7),
      }}
    >
      <NavGlyph
        icon={props.item.icon}
        iconActive={props.item.iconActive}
        active={props.active}
        activeStyle={props.style.activeGlyph}
        itemId={props.item.id}
        iconSet={props.style.iconSet}
        size={spec().icon * PREVIEW_SCALE}
      />
      <Show when={spec().labelSize > 0}>
        <span
          class="max-w-full truncate font-medium leading-tight"
          style={{ 'font-size': preview(spec().labelSize) }}
        >
          {props.item.label}
        </span>
      </Show>
    </span>
  );
}

/** A small window with the navigation as `style` draws it, at half its size. */
export function NavigationPreview(props: { style: SidebarStyle }) {
  const isTop = () => props.style.position === 'top';
  /** Names take more room, so fewer sections fit the picture whole. */
  const items = () =>
    PREVIEW_ITEMS.slice(0, props.style.labels === 'none' ? 4 : 3);
  return (
    <span
      aria-hidden="true"
      class={cn(
        'pointer-events-none flex h-24 w-full overflow-hidden rounded-lg border border-edge-muted bg-[var(--color-rail-bg)]',
        isTop() && 'flex-col'
      )}
    >
      <span
        class={cn(
          'flex shrink-0 items-center',
          isTop() ? 'w-full overflow-hidden px-1' : 'flex-col px-0.5 pt-1.5',
          isTop() &&
            props.style.align === 'center' &&
            props.style.labels !== 'beside' &&
            'justify-center'
        )}
        style={
          isTop()
            ? { height: preview(topNavSpec(props.style).height) }
            : { width: preview(leftNavSpec(props.style).width) }
        }
      >
        <span
          class={cn(
            'flex items-center gap-0.5',
            !isTop() && 'w-full flex-col',
            navSectionsClass(props.style.look)
          )}
        >
          <For each={items()}>
            {(item, index) => (
              <PreviewItem
                item={item}
                active={index() === 0}
                style={props.style}
              />
            )}
          </For>
        </span>
      </span>
      <span
        class={cn(
          'min-w-0 flex-1 border border-edge-muted bg-panel',
          isTop() ? 'mx-1 mb-1 rounded-md' : 'my-1 mr-1 rounded-md'
        )}
      />
    </span>
  );
}
