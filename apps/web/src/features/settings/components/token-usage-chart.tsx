import { formatLocale, t } from '@app/lib/i18n';
import type { RecentStep } from '@service-auth/generated/schemas/recentStep';
import type { StepConsumption } from '@service-auth/generated/schemas/stepConsumption';
import { cn } from '@ui';
import { createSignal, Index, Show } from 'solid-js';
import { niceCeiling, tokensOf } from '../core/token-usage';
import { costText, whole } from './consumption-breakdown';
import { compactNumber } from './usage-figures';

/** The most dates that fit under the bars on a phone. */
const MAX_TICKS = 5;

/** Hours are the viewer's own; days are cut in UTC, as they are counted. */
export function stepText(start: string, step: RecentStep) {
  const options: Intl.DateTimeFormatOptions =
    step === 'hour'
      ? { hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short', timeZone: 'UTC' };
  return new Intl.DateTimeFormat(formatLocale(), options).format(
    new Date(start)
  );
}

function Readout(props: {
  row: StepConsumption;
  step: RecentStep;
  /** The row is the largest, not one the person chose. */
  busiest: boolean;
}) {
  const details = () =>
    [
      t('tokenUsage.inputOf', {
        count: compactNumber(props.row.used.inputTokens),
      }),
      t('tokenUsage.outputOf', {
        count: compactNumber(props.row.used.outputTokens),
      }),
      t('tokenUsage.callsOf', { count: whole(props.row.used.calls) }),
      costText(props.row.used),
    ].join(' · ');
  return (
    <p class="min-h-10 text-sm tabular-nums" data-token-readout>
      <Show when={props.busiest}>
        <span class="text-ink-muted">{t('tokenUsage.busiest')} </span>
      </Show>
      <span class="font-medium text-ink">
        {stepText(props.row.start, props.step)}:{' '}
        {t('tokenUsage.tokensOf', {
          count: compactNumber(tokensOf(props.row.used)),
        })}
      </span>
      <Show when={props.row.used.calls > 0}>
        <span class="block text-xs text-ink-muted">{details()}</span>
      </Show>
    </p>
  );
}

/**
 * Tokens by hour or by day. The bar under the pointer, the finger or the
 * keyboard is told in words above, since a phone has no tooltips.
 */
export function TokenUsageChart(props: {
  steps: readonly StepConsumption[];
  step: RecentStep;
}) {
  const [chosen, setChosen] = createSignal<number>();
  const bars: HTMLButtonElement[] = [];
  const last = () => props.steps.length - 1;
  const top = () =>
    niceCeiling(Math.max(...props.steps.map((it) => tokensOf(it.used))));
  const busiest = () =>
    props.steps.reduce(
      (best, it, index) =>
        tokensOf(it.used) > tokensOf(props.steps[best].used) ? index : best,
      0
    );
  // A shorter period can leave the choice past its end.
  const shown = () => {
    const index = chosen();
    return index !== undefined && index <= last() ? index : busiest();
  };
  const tickEvery = () => Math.ceil(props.steps.length / MAX_TICKS);
  const hasTick = (index: number) => (last() - index) % tickEvery() === 0;

  const move = (event: KeyboardEvent, index: number) => {
    const next = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: last(),
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    bars[Math.min(Math.max(next, 0), last())]?.focus();
  };

  return (
    <div class="flex min-w-0 flex-col gap-3">
      <Readout
        row={props.steps[shown()]}
        step={props.step}
        busiest={chosen() === undefined}
      />
      <div class="flex min-w-0 gap-2">
        <div
          class="flex h-40 shrink-0 flex-col justify-between text-right text-xs tabular-nums text-ink-muted"
          aria-hidden="true"
        >
          <span class="-translate-y-1/2">{compactNumber(top())}</span>
          <span>{compactNumber(top() / 2)}</span>
          <span class="translate-y-1/2">0</span>
        </div>
        <div class="relative min-w-0 flex-1 pb-6">
          <div
            class="pointer-events-none absolute inset-x-0 top-0 flex h-40 flex-col justify-between"
            aria-hidden="true"
          >
            <div class="border-t border-edge-muted" />
            <div class="border-t border-edge-muted" />
            <div class="border-t border-edge" />
          </div>
          <div
            role="group"
            aria-label={t(
              props.step === 'hour' ? 'tokenUsage.byHour' : 'tokenUsage.byDay'
            )}
            class="relative flex h-40 gap-0.5"
            onPointerLeave={() => setChosen(undefined)}
          >
            <Index each={props.steps}>
              {(row, index) => (
                <button
                  ref={(element) => {
                    bars[index] = element;
                  }}
                  type="button"
                  tabIndex={index === shown() ? 0 : -1}
                  aria-label={t('tokenUsage.barLabel', {
                    when: stepText(row().start, props.step),
                    tokens: whole(tokensOf(row().used)),
                    cost: costText(row().used),
                  })}
                  class="group relative flex h-full min-w-0 flex-1 items-end justify-center rounded-t outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  onPointerEnter={() => setChosen(index)}
                  onClick={() => setChosen(index)}
                  onFocus={() => setChosen(index)}
                  onBlur={() => setChosen(undefined)}
                  onKeyDown={(event) => move(event, index)}
                >
                  <span
                    class={cn(
                      'w-full max-w-8 rounded-t bg-accent transition-opacity duration-150 motion-reduce:transition-none',
                      chosen() !== undefined &&
                        chosen() !== index &&
                        'opacity-50',
                      tokensOf(row().used) > 0 && 'min-h-0.5'
                    )}
                    style={{
                      height: `${(tokensOf(row().used) / top()) * 100}%`,
                    }}
                  />
                  <Show when={hasTick(index)}>
                    <span
                      class={cn(
                        'absolute top-full mt-1.5 text-xs font-normal whitespace-nowrap text-ink-muted',
                        index === last()
                          ? 'right-0'
                          : 'left-1/2 -translate-x-1/2'
                      )}
                      aria-hidden="true"
                    >
                      {stepText(row().start, props.step)}
                    </span>
                  </Show>
                </button>
              )}
            </Index>
          </div>
        </div>
      </div>
    </div>
  );
}
