import { formatLocale, t } from '@app/lib/i18n';
import type { MonthlyRuns } from '@service-scheduled-action/generated/schemas';
import { cn } from '@ui';
import { Show } from 'solid-js';

/** How many of the month's free routine runs are used, and what comes after. */
export function MonthlyRunsMeter(props: { runs: MonthlyRuns; class?: string }) {
  const number = (value: number) => value.toLocaleString(formatLocale());
  const free = () => number(props.runs.freeRuns);
  const capped = () => typeof props.runs.limit === 'number';
  const pastFree = () => props.runs.used >= props.runs.freeRuns;
  const usedUp = () =>
    typeof props.runs.limit === 'number' && props.runs.used >= props.runs.limit;
  // One run of ten thousand is still something to see.
  const width = () =>
    props.runs.used > 0
      ? Math.min(
          100,
          Math.max(1, (props.runs.used / props.runs.freeRuns) * 100)
        )
      : 0;
  const value = () =>
    capped() || !pastFree()
      ? t('routineRunLimit.usedOf', {
          used: number(props.runs.used),
          total: free(),
        })
      : number(props.runs.used);
  const date = () =>
    new Date(props.runs.resetsAt).toLocaleDateString(formatLocale(), {
      month: 'long',
      day: 'numeric',
    });
  const hint = () => {
    if (usedUp()) return t('routineRunLimit.usedUp', { date: date() });
    return capped()
      ? t('routineRunLimit.freeHint', { date: date() })
      : t('routineRunLimit.paidHint', { total: free(), date: date() });
  };
  return (
    <section
      aria-label={t('routineRunLimit.title')}
      class={cn('flex min-w-0 flex-col gap-2', props.class)}
    >
      <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm font-medium text-ink">
        <span>{t('routineRunLimit.title')}</span>
        <span class="tabular-nums">{value()}</span>
      </div>
      <Show when={capped() || !pastFree()}>
        <div
          role="meter"
          aria-label={t('routineRunLimit.title')}
          aria-valuemin={0}
          aria-valuemax={props.runs.freeRuns}
          aria-valuenow={Math.min(props.runs.used, props.runs.freeRuns)}
          aria-valuetext={value()}
          class="h-2 w-full overflow-hidden rounded-full bg-active"
        >
          <div
            class={cn(
              'h-full rounded-full',
              usedUp() ? 'bg-failure' : 'bg-accent'
            )}
            style={{ width: `${width()}%` }}
          />
        </div>
      </Show>
      <p
        class={cn('text-xs', usedUp() ? 'text-failure' : 'text-ink-muted')}
        role={usedUp() ? 'status' : undefined}
      >
        {hint()}
      </p>
    </section>
  );
}
