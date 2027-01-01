import { t } from '@app/lib/i18n';
import { createMemo, createUniqueId, For } from 'solid-js';
import { drawTwin, TWIN_SIZE } from '../core/drawing';
import type { Accuracy } from '../core/profile';
import type { ProfileArea } from '../core/route';
import { AreaName } from './area-name';

/**
 * Two sets of contours: how the person acted and how the app expected them to.
 * Where they part, its guesses in that area were wrong.
 */
export function TwinDrawing(props: {
  accuracyOf: (area: ProfileArea) => Accuracy;
  onArea: (area: ProfileArea) => void;
}) {
  const title = createUniqueId();
  const drawing = createMemo(() => drawTwin(props.accuracyOf));
  return (
    <div class="relative mx-auto my-[16%] aspect-square w-[52%] @lg:w-[58%]">
      <svg
        viewBox={`0 0 ${TWIN_SIZE} ${TWIN_SIZE}`}
        class="size-full overflow-visible"
        role="img"
        aria-labelledby={title}
      >
        <title id={title}>{t('livingProfile.drawingLabel')}</title>
        <g fill="none" stroke-width="1">
          <For each={drawing().misses}>
            {(line) => (
              <path class="stroke-red" d={line.d} opacity={line.opacity} />
            )}
          </For>
          <For each={drawing().actual}>
            {(line) => (
              <path class="stroke-blue" d={line.d} opacity={line.opacity} />
            )}
          </For>
          <For each={drawing().expected}>
            {(line) => (
              <path class="stroke-violet" d={line.d} opacity={line.opacity} />
            )}
          </For>
          <path
            class="stroke-violet"
            stroke-width="2.5"
            d={drawing().expectedEdge}
          />
          <path
            class="stroke-blue"
            stroke-width="2.5"
            d={drawing().actualEdge}
          />
        </g>
      </svg>
      <For each={drawing().labels}>
        {(label) => {
          const accuracy = () => props.accuracyOf(label.area);
          return (
            <button
              type="button"
              class="absolute flex items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-1 text-xs font-medium text-ink outline-none not-touch:hover:bg-hover keyboard:focus-visible:ring-2 keyboard:focus-visible:ring-edge-focus touch:min-h-11 @2xl:text-sm"
              style={{
                left: `${label.x * 100}%`,
                top: `${label.y * 100}%`,
                transform: `translate(${-50 + label.lean * 12}%, -50%)`,
              }}
              onClick={() => props.onArea(label.area)}
            >
              <AreaName area={label.area} />
              {accuracy().checked > 0 && (
                <span class="hidden font-normal text-ink-muted tabular-nums @lg:inline">
                  {`${accuracy().hits}/${accuracy().checked}`}
                </span>
              )}
            </button>
          );
        }}
      </For>
    </div>
  );
}
