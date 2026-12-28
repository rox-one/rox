import { UnreadCount } from '@entity/components/UnreadCount';
import { UnreadIndicator } from '@entity/components/UnreadIndicator';
import { cn } from '@ui';
import { popMark } from '@ui/motion/effects';
import { createEffect, on, Show } from 'solid-js';

/**
 * A rail button's unread mark: a dot, or the count when the section has one.
 * Fixed geometry keeps the glyph still as unread state changes.
 */
export function SidebarUnreadDot(props: {
  active?: boolean;
  count?: string;
  /** In a row, the mark stands at its end instead of over the glyph. */
  inline?: boolean;
}) {
  let mark!: HTMLSpanElement;
  // Only the first unread item moves the mark: a series is one piece of news.
  createEffect(
    on(
      () => props.active,
      (active, before) => {
        const shown = mark.firstElementChild;
        if (active && before === false && shown instanceof HTMLElement)
          popMark(shown);
      },
      { defer: true }
    )
  );
  return (
    <span ref={mark} class="contents">
      <Show
        when={props.active && props.count}
        fallback={
          <span
            aria-hidden="true"
            data-sidebar-unread-dot
            class={cn(
              'pointer-events-none rounded-full',
              props.inline
                ? 'shrink-0'
                : 'absolute right-1 top-1 ring-2 ring-surface',
              // In a row the name takes the room of a mark that is off.
              !props.active && (props.inline ? 'hidden' : 'opacity-0')
            )}
          >
            <UnreadIndicator active class="size-1.5" />
          </span>
        }
      >
        {(count) => (
          // Anchored to the button's right edge: the rail's scroller clips
          // anything past it, so a longer count grows towards the glyph.
          <UnreadCount
            label={count()}
            data-sidebar-unread-count
            class={
              props.inline
                ? 'static ring-0'
                : 'absolute right-0 top-0.5 ring-surface'
            }
          />
        )}
      </Show>
    </span>
  );
}
