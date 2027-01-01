import { t } from '@app/lib/i18n';
import { finishes, night } from '@core/identity/finish';
import { cn } from '@ui';
import { Index } from 'solid-js';

export type DayFigure = {
  /** Undefined while it is not known. */
  value?: string;
  label: string;
  onOpen: () => void;
};

const [STEM, , LEG] = finishes.clear.tones;
// White text can be read on the bowl of the darker tile only.
const [, BOWL] = finishes.frost.tones;

const [TEXT] = night.tones;

/** The four quarters of the logo: where each has its corner, and its color. */
const QUARTERS = [
  { paint: STEM, corner: 'top' },
  { paint: BOWL, corner: 'bottom' },
  { paint: STEM, corner: 'bottom' },
  { paint: LEG, corner: 'bottom' },
] as const;

/** Four facts, each large in a quarter of the logo. */
export function DayFigures(props: {
  figures: readonly [DayFigure, DayFigure, DayFigure, DayFigure];
}) {
  return (
    <ul class="grid shrink-0 grid-cols-2 gap-1.5 @2xl/hero:grid-cols-4">
      <Index each={props.figures}>
        {(figure, index) => {
          const quarter = QUARTERS[index]!;
          return (
            <li class="min-w-0">
              <button
                type="button"
                onClick={() => figure().onOpen()}
                style={{ background: quarter.paint, color: TEXT }}
                class={cn(
                  'flex h-32 w-full min-w-0 flex-col items-start p-4 text-left outline-none transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-edge-focus @4xl/hero:size-36',
                  quarter.corner === 'top'
                    ? 'justify-start rounded-br-[8rem] @4xl/hero:rounded-br-[9rem]'
                    : 'justify-end rounded-tr-[8rem] @4xl/hero:rounded-tr-[9rem]'
                )}
              >
                <span
                  class={cn(
                    'font-light leading-none tracking-tight tabular-nums',
                    (figure().value?.length ?? 0) > 3 ? 'text-3xl' : 'text-5xl'
                  )}
                >
                  <span aria-hidden={figure().value === undefined}>
                    {figure().value ?? '–'}
                  </span>
                  <span class="sr-only">
                    {figure().value === undefined ? t('home.heroUnknown') : ''}
                  </span>
                </span>
                <span class="mt-1.5 w-full truncate text-sm">
                  {figure().label}
                </span>
              </button>
            </li>
          );
        }}
      </Index>
    </ul>
  );
}
