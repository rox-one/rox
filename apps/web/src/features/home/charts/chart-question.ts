import {
  type ReferenceNames,
  resultCell,
  resultCellText,
} from '@app/features/database-query/core/answer-cell';
import { formatAnswerDayInYear } from '@app/features/database-query/core/answer-format';
import {
  formatQueryValue,
  type QueryAnswer,
} from '@app/features/database-query/core/query';
import type { QueryChartData } from '@app/features/database-query/core/query-chart';
import { formatLocale, t } from '@app/lib/i18n';
import type { ColumnDetail } from '@service-storage/generated/schemas/columnDetail';
import { DataType } from '@service-storage/generated/schemas/dataType';
import type { TableDetail } from '@service-storage/generated/schemas/tableDetail';
import {
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from 'date-fns';
import { match } from 'ts-pattern';
import type { ChartWidgetId } from '../bento/types';

/** How long one bar of a chart by dates is. */
export type ChartPeriod = 'day' | 'week' | 'month';

/** A chart's bars: one per period, or one per value of the column. */
export type ChartStep = ChartPeriod | 'value';

/** Bars a chart by dates has, the last of them today's. */
const PERIOD_BARS: Record<ChartPeriod, number> = {
  day: 30,
  week: 12,
  month: 12,
};

/** Bars a chart by values has before the rest are added up in one more. */
const VALUE_BARS = 8;

const CHART_ID =
  /^chart-(day|week|month|value)-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

/**
 * A saved question never changes, so its id and the step say everything about
 * the chart. The server takes up to 64 lower-case letters, digits and dashes.
 */
export const chartWidgetId = (
  step: ChartStep,
  queryId: string
): ChartWidgetId => `chart-${step}-${queryId.toLowerCase()}`;

export function readChartWidgetId(
  id: string
): { step: ChartStep; queryId: string } | undefined {
  const [, step, queryId] = CHART_ID.exec(id) ?? [];
  return step && queryId ? { step: step as ChartStep, queryId } : undefined;
}

export const columnName = ({ column, definition }: ColumnDetail): string =>
  column.display_name ?? definition.definition.display_name;

const dataType = ({ definition }: ColumnDetail) =>
  definition.definition.data_type;

const isSingle = ({ column, definition }: ColumnDetail) =>
  !definition.definition.is_multi_select && column.config?.kind !== 'link';

/** What records can be split by, the likeliest first. */
const GROUP_TYPES: readonly DataType[] = [
  DataType.DATE,
  DataType.SELECT_STRING,
  DataType.SELECT_NUMBER,
  DataType.ENTITY,
  DataType.BOOLEAN,
  DataType.STRING,
];

export const isDateColumn = (column: ColumnDetail): boolean =>
  dataType(column) === DataType.DATE;

/** The columns a table's records can be split by, the likeliest first. */
export const groupColumns = (table: TableDetail): ColumnDetail[] =>
  GROUP_TYPES.flatMap((type) =>
    table.columns.filter(
      (column) => dataType(column) === type && isSingle(column)
    )
  );

/** The columns whose numbers can be added up. */
export const sumColumns = (table: TableDetail): ColumnDetail[] =>
  table.columns.filter(
    (column) => dataType(column) === DataType.NUMBER && isSingle(column)
  );

/** The question behind a chart. Its second column is named as the chart. */
export function chartSql(input: {
  table: TableDetail;
  by: ColumnDetail;
  /** Adds up this column; without it the records are counted. */
  sum?: ColumnDetail;
  title: string;
}): string {
  const value = input.sum ? `SUM(${input.sum.sql_name})` : 'COUNT(*)';
  const title = `"${input.title.replaceAll('"', '""')}"`;
  const by = input.by.sql_name;
  return `SELECT ${by}, ${value} AS ${title} FROM ${input.table.sql_name} GROUP BY ${by}`;
}

/** The name `chartSql` gave the chart. */
export function chartSqlTitle(sql: string): string | undefined {
  const quoted = /\) AS "((?:[^"]|"")+)" FROM /.exec(sql)?.[1];
  return quoted?.replaceAll('""', '"');
}

export type HomeChart = {
  data: QueryChartData;
  /** What the bars add up to. */
  total: number;
};

type Bar = { label: string; value: number; running?: boolean };

const numberOf = (row: QueryAnswer['rows'][number]): number => {
  const cell = row[1];
  return cell?.type === 'number' ? cell.value : 0;
};

const startOf = (period: ChartPeriod, date: Date): Date =>
  match(period)
    .with('day', () => startOfDay(date))
    .with('week', () => startOfWeek(date, { weekStartsOn: 1 }))
    .with('month', () => startOfMonth(date))
    .exhaustive();

const earlier = (period: ChartPeriod, date: Date, count: number): Date =>
  match(period)
    .with('day', () => subDays(date, count))
    .with('week', () => subWeeks(date, count))
    .with('month', () => subMonths(date, count))
    .exhaustive();

const periodLabel = (period: ChartPeriod, date: Date): string =>
  period === 'month'
    ? new Intl.DateTimeFormat(formatLocale(), {
        month: 'short',
        year: 'numeric',
      }).format(date)
    : formatAnswerDayInYear(date);

/**
 * A bar per period up to now, or none when no record falls in them. A period
 * without records between others is a zero, not a gap.
 */
function periodBars(
  answer: QueryAnswer,
  period: ChartPeriod,
  now: Date
): Bar[] {
  const last = startOf(period, now);
  const count = PERIOD_BARS[period];
  const starts = [
    ...Array.from({ length: count - 1 }, (_, index) =>
      earlier(period, last, count - 1 - index)
    ),
    last,
  ];
  const shown = new Set(starts.map((start) => start.getTime()));
  const sums = new Map<number, number>();
  for (const row of answer.rows) {
    const cell = resultCell(row[0] ?? null, answer.columns[0]);
    if (cell.kind !== 'date') continue;
    const start = startOf(period, cell.date).getTime();
    if (shown.has(start))
      sums.set(start, (sums.get(start) ?? 0) + numberOf(row));
  }
  if (sums.size === 0) return [];
  return starts.map((start) => ({
    label: periodLabel(period, start),
    value: sums.get(start.getTime()) ?? 0,
    running: start === last,
  }));
}

/** A bar per value, the largest first; values that read the same are one. */
function valueBars(answer: QueryAnswer, names: ReferenceNames): Bar[] {
  const sums = new Map<string, number>();
  for (const row of answer.rows) {
    const cell = resultCell(row[0] ?? null, answer.columns[0]);
    const label =
      cell.kind === 'empty'
        ? t('home.chartNoValue')
        : resultCellText(cell, names);
    sums.set(label, (sums.get(label) ?? 0) + numberOf(row));
  }
  const bars = [...sums]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
  if (bars.length <= VALUE_BARS + 1) return bars;
  const rest = bars.slice(VALUE_BARS);
  return [
    ...bars.slice(0, VALUE_BARS),
    {
      label: t('home.chartRest', { count: rest.length }),
      value: rest.reduce((sum, bar) => sum + bar.value, 0),
    },
  ];
}

/** The bars of an answer to `chartSql`; `undefined` when there are none. */
export function homeChart(input: {
  answer: QueryAnswer;
  step: ChartStep;
  title: string;
  names: ReferenceNames;
  now: Date;
}): HomeChart | undefined {
  const { answer, step, title } = input;
  const bars =
    step === 'value'
      ? valueBars(answer, input.names)
      : periodBars(answer, step, input.now);
  if (bars.length === 0) return undefined;
  return {
    total: bars.reduce((sum, bar) => sum + bar.value, 0),
    data: {
      mark: 'bar',
      config: { x: answer.columns[0].name, y: [title] },
      stack: false,
      title,
      // Periods stand side by side as columns, values lie one under another.
      scale: step === 'value' ? 'category' : 'date',
      categories: bars.map((bar) => bar.label),
      series: [title],
      omitted: 0,
      points: bars.map(({ label, value, running }) => ({
        x: label,
        label,
        series: title,
        value,
        tip: [
          running ? t('home.chartRunning', { period: label }) : label,
          `${title}: ${formatQueryValue(value)}`,
        ].join('\n'),
      })),
    },
  };
}
