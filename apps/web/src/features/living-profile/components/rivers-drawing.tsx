import { cn } from '@ui/utils/classname';
import { createMemo, createSignal, For } from 'solid-js';
import { drawRivers, RIVERS_WIDTH } from '../core/drawing';
import type { SourceProgress } from '../core/profile';
import type { ProfileArea, ProfileSource } from '../core/route';
import { AreaName } from './area-name';
import { AREA_TONE } from './area-tone';
import { sourceLabel } from './labels';
import { SourceIcon } from './source-icon';

type End = ProfileSource | ProfileArea;

/** What every source told about every area; wider means more facts. */
export function RiversDrawing(props: {
  sources: readonly SourceProgress[];
  onSource: (source: ProfileSource) => void;
  onArea: (area: ProfileArea) => void;
}) {
  const rivers = createMemo(() => drawRivers(props.sources));
  /** The end pointed at; its own ribbons stay, the others fade. */
  const [end, setEnd] = createSignal<End>();
  const pointed = (own: End) => ({
    onPointerEnter: () => setEnd(own),
    onPointerLeave: () => setEnd(undefined),
    onFocus: () => setEnd(own),
    onBlur: () => setEnd(undefined),
  });
  const faded = (source: ProfileSource, area: ProfileArea) => {
    const own = end();
    return own !== undefined && own !== source && own !== area;
  };
  return (
    <div
      class="grid grid-cols-[minmax(0,7.5rem)_minmax(3rem,1fr)_minmax(0,7.5rem)] gap-2 @2xl:grid-cols-[11rem_1fr_11rem]"
      style={{ height: `${rivers().height}px` }}
    >
      <ul class="relative">
        <For each={rivers().sources}>
          {(node) => (
            <li
              class="absolute inset-x-0"
              style={{ top: `${node.top}px`, height: `${node.height}px` }}
            >
              <button
                type="button"
                class={cn(
                  'flex size-full items-center gap-2 rounded-lg bg-control px-2 text-left text-xs text-ink outline-none not-touch:hover:bg-hover keyboard:focus-visible:ring-2 keyboard:focus-visible:ring-edge-focus @2xl:text-sm',
                  node.facts === 0 && 'text-ink-muted'
                )}
                onClick={() => props.onSource(node.id)}
                {...pointed(node.id)}
              >
                <SourceIcon source={node.id} />
                <span class="min-w-0 flex-1 truncate">
                  {sourceLabel(node.id)}
                </span>
                <span class="text-ink-muted tabular-nums">{node.facts}</span>
              </button>
            </li>
          )}
        </For>
      </ul>
      <svg
        viewBox={`0 0 ${RIVERS_WIDTH} ${rivers().height}`}
        preserveAspectRatio="none"
        class="size-full"
        aria-hidden="true"
      >
        <For each={rivers().ribbons}>
          {(ribbon) => (
            <path
              d={ribbon.d}
              class={cn(
                'opacity-35 transition-opacity duration-150 motion-reduce:transition-none',
                AREA_TONE[ribbon.area].flow,
                faded(ribbon.source, ribbon.area) && 'opacity-10'
              )}
            />
          )}
        </For>
      </svg>
      <ul class="relative">
        <For each={rivers().areas}>
          {(node) => (
            <li
              class="absolute inset-x-0"
              style={{ top: `${node.top}px`, height: `${node.height}px` }}
            >
              <button
                type="button"
                class={cn(
                  'flex size-full items-center gap-2 rounded-lg bg-control px-2 text-left text-xs text-ink outline-none not-touch:hover:bg-hover keyboard:focus-visible:ring-2 keyboard:focus-visible:ring-edge-focus @2xl:text-sm',
                  node.facts === 0 && 'text-ink-muted'
                )}
                onClick={() => props.onArea(node.id)}
                {...pointed(node.id)}
              >
                <AreaName area={node.id} class="flex-1" />
                <span class="text-ink-muted tabular-nums">{node.facts}</span>
              </button>
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}
