import type { HotkeyToken } from '@core/hotkey/tokens';
import { cn, Hotkey } from '@ui';
import { For, type JSX, Show } from 'solid-js';
import {
  type LeftNavSpec,
  SHORTCUT_SIZE,
  scaled,
  TOP_NAV,
  type TopNavSpec,
  topItemHeight,
} from './density-config';
import type { NavFrame } from './nav-frame';
import type { SidebarLabels, SidebarLook } from './use-sidebar-prefs';

type NavButtonState = {
  /** The button's page is the one on screen. */
  active?: boolean;
  /** Create, search, help and the like: smaller marks than the sections. */
  action?: boolean;
  /** The action says its name and key inside, whatever the sections do. */
  named?: boolean;
};

/** Placement of tooltips and menus, away from the navigation. */
export const navTooltipPlacement = (frame: NavFrame): 'bottom' | 'right' =>
  frame.position === 'top' ? 'bottom' : 'right';

/** Sizes of a named action: a row, also where the sections' names are below. */
const namedSpec = (frame: NavFrame): TopNavSpec =>
  TOP_NAV.beside[frame.style().density];

/** Whether the frame's buttons are rows: an icon with its name beside it. */
export const isNavRow = (frame: NavFrame): boolean =>
  frame.position === 'left' && frame.style().labels === 'beside';

/** Where a menu opened from the navigation goes, away from it. */
export const navMenuPlacement = (
  frame: NavFrame,
  edge: 'start' | 'end'
): 'bottom-start' | 'bottom-end' | 'right-start' | 'right-end' =>
  `${navTooltipPlacement(frame)}-${edge}`;

/** Shape and colours of a button in each look, shared with the settings preview. */
export function navLookClass(look: SidebarLook, state: NavButtonState) {
  return cn(
    look === 'free' ? 'rounded-xl mercury:rounded-control' : 'rounded-full',
    // Only the sections are pills; actions around them stay quieter.
    look === 'pills' &&
      !state.action &&
      'bg-[var(--color-rail-create-bg)] ring-1 ring-inset ring-[var(--color-rail-edge)]',
    state.active
      ? 'bg-[var(--color-rail-active)] text-[var(--color-rail-active-ink)]'
      : 'text-[var(--color-rail-ink-muted)]'
  );
}

/** The surface of an action that stands out from the ones around it. */
export const NAV_ACTION_SURFACE =
  'bg-[var(--color-rail-create-bg)] ring-1 ring-inset ring-[var(--color-rail-edge)]';

/** The surface around all sections; only a capsule has one. */
export const navSectionsClass = (look: SidebarLook): string | undefined =>
  look === 'capsule'
    ? 'rounded-[1.375rem] bg-[var(--color-rail-create-bg)] ring-1 ring-inset ring-[var(--color-rail-edge)]'
    : undefined;

/** Direction of icon and caption for each label placement. */
export const navLabelsClass = (labels: SidebarLabels): string =>
  labels === 'beside' ? 'flex-row' : 'flex-col';

function leftStyle(spec: LeftNavSpec, row: boolean): JSX.CSSProperties {
  return {
    width: '100%',
    height: scaled(spec.itemSize),
    gap: scaled(spec.labelGap),
    ...(row && { 'padding-inline': scaled(9) }),
  };
}

function topStyle(spec: TopNavSpec, tight: boolean): JSX.CSSProperties {
  const height = topItemHeight(spec);
  return {
    height: scaled(height),
    'min-width': scaled(Math.min(height, 36)),
    'padding-inline': scaled(tight ? 4 : spec.paddingX),
    gap: scaled(spec.labelGap),
  };
}

/** Props that size, shape and colour a `Button` as part of the navigation. */
export function navButton(frame: NavFrame, state: NavButtonState = {}) {
  const { labels, look } = frame.style();
  const row = isNavRow(frame);
  const named = state.named ?? false;
  return {
    variant: 'ghost',
    size: 'icon-md',
    draggable: false,
    'aria-current': state.active ? 'page' : undefined,
    // An attribute rather than a class-only state, so the styling can be
    // retargeted from CSS and tests can select the active item.
    'data-active': state.active ? '' : undefined,
    'data-nav-placement': frame.position,
    style:
      frame.position === 'top'
        ? topStyle(
            named ? namedSpec(frame) : frame.top(),
            (state.action ?? false) && !named
          )
        : leftStyle(state.action ? frame.left() : frame.sections(), row),
    class: cn(
      'relative aspect-auto w-auto cursor-default',
      navLabelsClass(named ? 'beside' : labels),
      row && 'justify-start',
      navLookClass(look, state),
      !state.active &&
        'hover:bg-[var(--color-rail-hover)] hover:text-[var(--color-rail-ink)]',
      'transition-[color,background-color,transform] duration-150 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
      'active:scale-[0.94] motion-reduce:transition-none motion-reduce:active:scale-100'
    ),
  } as const;
}

/** A shortcut as plain keys, such as `R → F`, small enough for a nav button. */
export function NavShortcut(props: {
  tokens: readonly HotkeyToken[];
  class?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-nav-shortcut
      class={cn(
        'pointer-events-none flex shrink-0 items-center gap-px font-medium leading-none tabular-nums opacity-70',
        props.class
      )}
      style={{ 'font-size': scaled(SHORTCUT_SIZE) }}
    >
      <For each={props.tokens}>
        {(token, index) => (
          <>
            <Show when={index() > 0}>
              <span class="opacity-60">→</span>
            </Show>
            <Hotkey token={token} class="gap-0" />
          </>
        )}
      </For>
    </span>
  );
}

/**
 * What a navigation button shows: its glyph, and as the person chose, its
 * name under or beside the glyph and its shortcut. `children` are marks that
 * go before the shortcut in a row, or float over the button elsewhere.
 */
export function NavButtonContent(props: {
  frame: NavFrame;
  glyph: JSX.Element;
  /** The name shown, shorter than the full one where that would be cut. */
  caption: string;
  shortcut?: readonly HotkeyToken[];
  action?: boolean;
  named?: boolean;
  children?: JSX.Element;
}) {
  const style = () => props.frame.style();
  const isTop = () => props.frame.position === 'top';
  const row = () => isNavRow(props.frame);
  const beside = () => props.named || style().labels === 'beside';
  const labelSize = () => {
    if (props.named) return namedSpec(props.frame).labelSize;
    return isTop() ? props.frame.top().labelSize : props.frame.left().labelSize;
  };
  // Actions are known by their glyphs; rows name everything they list.
  const showCaption = () =>
    labelSize() > 0 && (!props.action || row() || props.named);

  return (
    <>
      <Show when={row()} fallback={props.glyph}>
        <span
          class="flex shrink-0 items-center justify-center"
          style={{ width: scaled(20) }}
        >
          {props.glyph}
        </span>
      </Show>
      <Show when={showCaption()}>
        <span
          aria-hidden="true"
          data-nav-caption
          class={cn(
            // The caption stands above the button's own surface, which would veil it.
            // Named top-bar actions keep their full localized label without ellipsis clipping.
            'pointer-events-none relative leading-tight font-medium',
            props.named
              ? 'shrink-0 whitespace-nowrap text-left'
              : cn(
                  // Non-named captions clip overflow to keep a single line.
                  'truncate',
                  beside()
                    ? 'min-w-0 text-left'
                    : 'max-w-full shrink-0 text-center tracking-tight',
                  // Marks and the shortcut stand at the end of a row.
                  row() && 'flex-1',
                  isTop() && 'max-w-[10rem]'
                )
          )}
          style={{ 'font-size': scaled(labelSize()) }}
        >
          {props.caption}
        </span>
      </Show>
      {props.children}
      <Show when={(style().showShortcuts || props.named) && props.shortcut}>
        {(tokens) => <NavShortcut tokens={tokens()} />}
      </Show>
    </>
  );
}
