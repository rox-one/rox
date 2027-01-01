import { cn, Tooltip } from '@ui';
import { createMemo, For, Show } from 'solid-js';
import {
  type DayItem,
  type DayItemKind,
  type DayWindow,
  hourTicks,
  packRows,
  placeInDay,
} from '../core/day-timeline';

export type DayLane = {
  kind: DayItemKind;
  title: string;
  /** The most important ones first: the last ones may find no room. */
  items: readonly DayItem[];
  maxRows: number;
  /** Opens the whole list, where what found no room is. */
  openAll: () => void;
};

const KIND_BLOCK: Record<DayItemKind, string> = {
  meeting: 'bg-orange-bg text-orange-ink',
  task: 'bg-green-bg text-green-ink',
  agent: 'bg-violet-bg text-violet-ink',
};

const KIND_BAR: Record<DayItemKind, string> = {
  meeting: 'bg-orange',
  task: 'bg-green',
  agent: 'bg-violet',
};

const ROW_HEIGHT = 1.875;

/** A day from left to right: a lane per kind and a line at the present. */
export function DayStrip(props: {
  now: Date;
  nowLabel: string;
  window: DayWindow;
  lanes: readonly DayLane[];
  timeOf: (at: number) => string;
  /** Names an item with its time, for its tooltip and a screen reader. */
  describe: (item: DayItem) => string;
  moreLabel: (count: number) => string;
  open: (item: DayItem) => void;
}) {
  const ticks = createMemo(() => hourTicks(props.window));
  const present = () => placeInDay(props.now.getTime(), props.window);

  return (
    <div class="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2 px-2 pb-1">
      <span />
      <div class="relative h-5 text-xs tabular-nums text-ink-muted">
        <For each={ticks()}>
          {(at) => (
            <span
              // The hour under the present gives way to it.
              class={cn(
                'absolute -translate-x-1/2',
                Math.abs(placeInDay(at, props.window) - present()) < 5 &&
                  'invisible'
              )}
              style={{ left: `${placeInDay(at, props.window)}%` }}
              aria-hidden="true"
            >
              {props.timeOf(at)}
            </span>
          )}
        </For>
        <span
          data-testid="day-now"
          class="absolute z-2 -translate-x-1/2 rounded-full bg-accent px-1.5 font-medium whitespace-nowrap text-button-accent-ink"
          style={{ left: `clamp(1.5rem, ${present()}%, calc(100% - 1.5rem))` }}
        >
          <span class="sr-only">{`${props.nowLabel} `}</span>
          {props.timeOf(props.now.getTime())}
        </span>
      </div>
      <For each={props.lanes}>
        {(lane) => {
          const packed = createMemo(() =>
            packRows(lane.items, props.window, lane.maxRows)
          );
          return (
            <>
              <div class="flex flex-col items-start justify-center border-t border-edge-muted py-1.5">
                <h3 class="flex items-center gap-1.5 text-xs text-ink-muted">
                  <span
                    class={cn('size-1.5 rounded-full', KIND_BAR[lane.kind])}
                    aria-hidden="true"
                  />
                  {lane.title}
                </h3>
                <Show when={packed().hidden > 0}>
                  <button
                    type="button"
                    class="rounded-md pl-3 text-xs text-ink-muted outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-edge-focus"
                    onClick={() => lane.openAll()}
                  >
                    {props.moreLabel(packed().hidden)}
                  </button>
                </Show>
              </div>
              <div class="relative border-t border-edge-muted py-1.5">
                <For each={ticks()}>
                  {(at) => (
                    <span
                      class="absolute inset-y-0 w-px bg-edge-muted"
                      style={{ left: `${placeInDay(at, props.window)}%` }}
                      aria-hidden="true"
                    />
                  )}
                </For>
                <ul
                  class="relative"
                  aria-label={lane.title}
                  style={{
                    height: `${Math.max(1, packed().rows) * ROW_HEIGHT}rem`,
                  }}
                >
                  <For each={packed().placed}>
                    {({ item, row, left, width, lasts }) => (
                      <li
                        class="absolute p-px"
                        style={{
                          left: `${left}%`,
                          width: `${width}%`,
                          top: `${row * ROW_HEIGHT}rem`,
                          height: `${ROW_HEIGHT}rem`,
                        }}
                      >
                        <Tooltip label={props.describe(item)} class="size-full">
                          {' '}
                          <button
                            type="button"
                            aria-label={props.describe(item)}
                            onClick={() => props.open(item)}
                            class={cn(
                              'relative flex size-full items-center overflow-hidden rounded-md px-1.5 text-left text-xs outline-none hover:brightness-95 focus-visible:outline-2 focus-visible:outline-edge-focus',
                              item.urgent
                                ? 'bg-failure-bg text-failure-ink'
                                : KIND_BLOCK[item.kind]
                            )}
                          >
                            <span
                              class={cn(
                                'absolute top-0 left-0 h-0.5 min-w-1',
                                item.urgent ? 'bg-failure' : KIND_BAR[item.kind]
                              )}
                              style={{ width: `${lasts}%` }}
                            />
                            <span class="truncate">{item.label}</span>
                          </button>
                        </Tooltip>
                      </li>
                    )}
                  </For>
                </ul>
                <span
                  class="pointer-events-none absolute inset-y-0 z-1 w-px bg-accent"
                  style={{ left: `${present()}%` }}
                  aria-hidden="true"
                />
              </div>
            </>
          );
        }}
      </For>
    </div>
  );
}
