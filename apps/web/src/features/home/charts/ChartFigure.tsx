import { PlotChart } from '@app/features/database-query/components/plot-chart';
import { formatAnswerNumber } from '@app/features/database-query/core/answer-format';
import {
  formatQueryValue,
  queryErrorMessage,
} from '@app/features/database-query/core/query';
import { answerNames } from '@app/features/database-query/queries/answer-names';
import type { LiveQuerySource } from '@app/features/database-query/queries/query-source';
import { type TranslationKey, t } from '@app/lib/i18n';
import { refreshInBackground } from '@queries/database-sql/create-database-sql-query';
import { createElementSize } from '@solid-primitives/resize-observer';
import { Button, Skeleton } from '@ui';
import { createMemo, createSignal, For, Match, Show, Switch } from 'solid-js';
import { type ChartStep, type HomeChart, homeChart } from './chart-question';

const PERIOD = {
  day: 'home.chartDays',
  week: 'home.chartWeeks',
  month: 'home.chartMonths',
  value: 'home.chartTotal',
} as const satisfies Record<ChartStep, TranslationKey>;

/** Before the element is measured. */
const FIRST_WIDTH = 320;

export function ChartSkeleton() {
  return (
    <Skeleton.Root label={t('home.chartLoading')} class="flex flex-col gap-4">
      <Skeleton.Box radius="md" class="h-9 w-32" />
      <Skeleton.Box radius="md" class="h-60 w-full" />
    </Skeleton.Root>
  );
}

/** A row per value: its name, its number and its share of the whole as a bar. */
function ValueRows(props: { chart: HomeChart }) {
  const share = (value: number) =>
    props.chart.total > 0 ? value / props.chart.total : 0;
  return (
    <ul class="flex flex-col gap-4">
      <For each={props.chart.data.points}>
        {(point) => (
          <li class="flex flex-col gap-1.5 text-sm">
            <span class="flex items-baseline gap-2">
              <span class="min-w-0 flex-1 truncate text-ink">
                {point.label}
              </span>
              <span class="font-medium tabular-nums text-ink">
                {formatQueryValue(point.value)}
              </span>
              <span class="w-10 text-right text-xs tabular-nums text-ink-muted">
                {formatAnswerNumber(share(point.value ?? 0), {
                  style: 'percent',
                  maximumFractionDigits: 0,
                })}
              </span>
            </span>
            <span
              aria-hidden="true"
              class="h-2.5 overflow-hidden rounded-full bg-blue/15"
            >
              <span
                class="block h-full rounded-full bg-blue"
                style={{ width: `${share(point.value ?? 0) * 100}%` }}
              />
            </span>
          </li>
        )}
      </For>
    </ul>
  );
}

/** What the bars add up to, large, over the bars. */
export function ChartFigure(props: {
  source: LiveQuerySource;
  step: ChartStep;
  title: string;
}) {
  const [element, setElement] = createSignal<HTMLElement>();
  const size = createElementSize(element);
  const names = answerNames(() => props.source.answer());
  const chart = createMemo(() => {
    const answer = props.source.answer();
    return (
      answer &&
      homeChart({
        answer,
        step: props.step,
        title: props.title,
        names: names(),
        now: new Date(),
      })
    );
  });
  const partial = () =>
    (props.source.answer()?.truncatedTables.length ?? 0) > 0;
  // A bar that starts at the left edge and a share of the whole can't show a
  // number below zero; the plot can.
  const asRows = (drawn: HomeChart) =>
    props.step === 'value' &&
    drawn.data.points.every((point) => (point.value ?? 0) >= 0);
  const failure = () =>
    props.source.answer() ? undefined : props.source.error();

  return (
    <div ref={setElement} class="min-w-0">
      <Switch fallback={<ChartSkeleton />}>
        <Match when={failure()}>
          {(error) => (
            <div role="alert" class="flex flex-col items-start gap-3 py-4">
              <p class="text-sm text-ink-muted">
                {queryErrorMessage(error(), false)}
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => refreshInBackground(props.source)}
              >
                {t('databaseAnswers.retry')}
              </Button>
            </div>
          )}
        </Match>
        <Match when={chart()}>
          {(drawn) => (
            <>
              <p class="mb-3 flex flex-wrap items-baseline gap-x-3">
                <span class="text-4xl font-light tracking-tight tabular-nums text-ink">
                  {formatQueryValue(drawn().total)}
                </span>
                <span class="text-sm text-ink-muted">
                  {t(PERIOD[props.step])}
                </span>
              </p>
              <Show
                when={asRows(drawn())}
                fallback={
                  <>
                    <PlotChart
                      data={drawn().data}
                      width={size.width || FIRST_WIDTH}
                      label={t('home.chartLabel', { title: props.title })}
                      glance={props.step !== 'value'}
                    />
                    <ul class="sr-only">
                      <For each={drawn().data.points}>
                        {(point) => (
                          <li>{`${point.label}: ${formatQueryValue(point.value)}`}</li>
                        )}
                      </For>
                    </ul>
                  </>
                }
              >
                <ValueRows chart={drawn()} />
              </Show>
              <Show when={partial()}>
                <p class="mt-2 text-xs text-ink-muted">
                  {t('home.chartPartial')}
                </p>
              </Show>
            </>
          )}
        </Match>
        <Match when={props.source.answer()}>
          <p role="status" class="py-4 text-sm text-ink-muted">
            {t(
              props.step === 'value'
                ? 'home.chartEmpty'
                : 'home.chartPeriodEmpty'
            )}
          </p>
        </Match>
      </Switch>
    </div>
  );
}
