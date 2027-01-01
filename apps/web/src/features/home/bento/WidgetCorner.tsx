import { HOME_WIDGET_SPANS } from './home-widget-catalog';
import type { HomeWidgetSpan } from './types';

const SHARE: Record<HomeWidgetSpan, number> = {
  '1/3': 1 / 3,
  '1/2': 1 / 2,
  '2/3': 2 / 3,
  full: 1,
};

/** The width nearest to `share` of the whole. */
export const nearestSpan = (share: number): HomeWidgetSpan =>
  HOME_WIDGET_SPANS.reduce((best, span) =>
    Math.abs(SHARE[span] - share) < Math.abs(SHARE[best] - share) ? span : best
  );

/**
 * Pulls a widget wider or narrower by hand. The widget's bar has a button for
 * every width, so this is for the pointer only.
 */
export function WidgetCorner(props: {
  span: HomeWidgetSpan;
  onSpan: (span: HomeWidgetSpan) => void;
}) {
  // Where the widget and its row begin and end, as they were at the press.
  let pulled: { left: number; whole: number } | undefined;
  return (
    <span
      aria-hidden="true"
      data-testid="widget-corner"
      class="absolute right-1 bottom-1 hidden size-6 cursor-ew-resize touch-none items-end justify-end p-1 text-ink-muted hover:text-ink @3xl/home:flex"
      // The slot itself can be dragged; a pull on its corner isn't that.
      draggable
      onDragStart={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onPointerDown={(event) => {
        const slot = event.currentTarget.parentElement;
        const row = slot?.parentElement;
        if (!slot || !row) return;
        pulled = {
          left: slot.getBoundingClientRect().left,
          whole: row.getBoundingClientRect().width,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!pulled) return;
        const span = nearestSpan((event.clientX - pulled.left) / pulled.whole);
        if (span !== props.span) props.onSpan(span);
      }}
      onLostPointerCapture={() => {
        pulled = undefined;
      }}
    >
      <span class="size-3 rounded-br-md border-r-2 border-b-2 border-current" />
    </span>
  );
}
