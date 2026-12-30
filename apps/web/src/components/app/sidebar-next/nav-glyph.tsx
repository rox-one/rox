import { cn } from '@ui';
import { type Component, For, type JSX, Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { match } from 'ts-pattern';
import { SectionMotion } from '../SectionMotion';
import { scaled } from './density-config';
import {
  IsometricGlyphSvg,
  resolveIsometricGlyphKey,
} from './isometric-glyphs';
import { getRuneGlyph, type RuneGlyphPath } from './rune-glyphs';
import type {
  SidebarActiveGlyph,
  SidebarIconSet,
  SidebarIsometricLook,
} from './use-sidebar-prefs';

/** Any SVG component — the rail uses the original Macro icon family. */
export type NavIcon = Component<JSX.SvgSVGAttributes<SVGSVGElement>>;

const SWAP = 'absolute inset-0 size-full';

const RunePathsSvg = (props: {
  paths: readonly RuneGlyphPath[];
  class?: string;
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class={props.class}
  >
    <For each={props.paths}>
      {(path) => (
        <path
          d={path.d}
          fill={path.hasFill ? 'currentColor' : 'none'}
          stroke={path.hasStroke ? 'currentColor' : 'none'}
        />
      )}
    </For>
  </svg>
);

/**
 * A nav glyph and its active state.
 *
 * Both weights are stacked in the same square box and swapped by opacity
 * alone, so neither reflows its button and the outline glyph does not blink out
 * before the filled one arrives. Both glyphs inherit currentColor from their
 * button, and share the same viewBox and optical center.
 *
 * The outline carries what tells one glyph from another. A filled weight in
 * the same colour covers it, so by default the fill is only a tint behind it.
 */
export const NavGlyph = (props: {
  icon: NavIcon;
  /** Filled counterpart of `icon`. Omit to keep one glyph in every state. */
  iconActive?: NavIcon;
  /** The glyph's page is on screen. Ignored without a filled counterpart. */
  active?: boolean;
  /** How an active glyph differs from the others. */
  activeStyle?: SidebarActiveGlyph;
  /** Sizes the box and, with it, both glyphs — e.g. `size-5`. */
  class?: string;
  /** Size in px at 100% interface scale, in place of a sizing class. */
  size?: number;
  /** Optional nav item slot id for Rune or Isometric lookup. */
  itemId?: string;
  /** Icon family preference (`phosphor` default, `rune`, or `isometric`). */
  iconSet?: SidebarIconSet;
  /** Surface treatment for the 3D isometric pack. */
  isometricLook?: SidebarIsometricLook;
}) => {
  const isometricKey = () =>
    props.iconSet === 'isometric' && props.itemId
      ? resolveIsometricGlyphKey(props.itemId)
      : undefined;
  const runeEntry = () =>
    props.iconSet === 'rune' && props.itemId
      ? getRuneGlyph(props.itemId)
      : undefined;
  const resolvedSet = () =>
    isometricKey() ? 'isometric' : runeEntry() ? 'rune' : 'phosphor';
  const state = () =>
    props.active ? (props.activeStyle ?? 'soft') : 'outline';
  const outlineClass = () =>
    cn(SWAP, state() === 'filled' ? 'opacity-0' : 'opacity-100');
  const fillClass = () =>
    match(state())
      .with('soft', () => cn(SWAP, 'opacity-10'))
      .with('filled', () => cn(SWAP, 'opacity-100'))
      .with('outline', () => cn(SWAP, 'opacity-0'))
      .exhaustive();

  return (
    <div
      data-icon-set={resolvedSet()}
      data-isometric-look={
        isometricKey() ? (props.isometricLook ?? 'accent') : undefined
      }
      data-glyph-state={state()}
      class={cn(
        'pointer-events-none relative flex shrink-0 items-center justify-center',
        props.class
      )}
      style={
        props.size
          ? { width: scaled(props.size), height: scaled(props.size) }
          : undefined
      }
    >
      <SectionMotion id={isometricKey() ? undefined : props.itemId}>
        <Show
          when={isometricKey()}
          fallback={
            <Show
              when={runeEntry()}
              fallback={
                <Show
                  when={props.iconActive}
                  fallback={
                    <Dynamic component={props.icon} class="size-full" />
                  }
                >
                  {(iconActive) => (
                    <>
                      <Dynamic
                        component={iconActive()}
                        aria-hidden="true"
                        class={fillClass()}
                      />
                      <Dynamic
                        component={props.icon}
                        aria-hidden="true"
                        class={outlineClass()}
                      />
                    </>
                  )}
                </Show>
              }
            >
              {(entry) => (
                <>
                  <RunePathsSvg paths={entry().fill} class={fillClass()} />
                  <RunePathsSvg paths={entry().normal} class={outlineClass()} />
                </>
              )}
            </Show>
          }
        >
          {(key) => (
            <IsometricGlyphSvg
              id={key()}
              look={props.isometricLook}
              active={props.active}
              activeStyle={props.activeStyle}
              class="size-full"
            />
          )}
        </Show>
      </SectionMotion>
    </div>
  );
};
