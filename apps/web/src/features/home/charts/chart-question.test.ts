import '@app/lib/i18n/vitest.setup';
import type { QueryAnswer } from '@app/features/database-query/core/query';
import { describe, expect, it } from 'vitest';
import {
  type ChartStep,
  chartSqlTitle,
  chartWidgetId,
  homeChart,
  readChartWidgetId,
} from './chart-question';

const QUERY = '01a2f000-0000-7000-8000-000000000950';
const NOW = new Date(2027, 0, 11, 12);

const answer = (
  type: 'date' | 'text',
  rows: [string | null, number][]
): QueryAnswer => ({
  columns: [
    { name: 'by', kind: type },
    { name: 'value', kind: 'number' },
  ],
  rows: rows.map(([by, value]) => [
    by === null ? null : { type, value: by },
    { type: 'number', value },
  ]),
  rowIds: [],
  readTables: [],
  readDatabaseIds: [],
  truncatedTables: [],
});

const bars = (step: ChartStep, from: QueryAnswer) =>
  homeChart({
    answer: from,
    step,
    title: 'Revenue',
    names: () => undefined,
    now: NOW,
  })?.data.points.map(({ value }) => value);

describe('a chart id', () => {
  it('gives back the step and the question', () => {
    const id = chartWidgetId('month', QUERY);
    expect(id.length).toBeLessThanOrEqual(64);
    expect(readChartWidgetId(id)).toEqual({ step: 'month', queryId: QUERY });
  });

  it('is refused when it names no step or question', () => {
    expect(readChartWidgetId(`chart-year-${QUERY}`)).toBeUndefined();
    expect(readChartWidgetId('chart-week-1')).toBeUndefined();
  });
});

it('reads the title of a question, quotes and all', () => {
  expect(
    chartSqlTitle(
      'SELECT "a", SUM("b") AS "So ""big""" FROM "d"."t" GROUP BY "a"'
    )
  ).toBe('So "big"');
  expect(chartSqlTitle('SELECT 1')).toBeUndefined();
});

describe('bars by period', () => {
  it('adds up a week that starts on Monday and leaves older records out', () => {
    const weeks = bars(
      'week',
      answer('date', [
        ['2027-01-11T09:00:00', 5],
        ['2027-01-10T09:00:00', 2],
        ['2027-01-04T09:00:00', 1],
        ['2026-01-04T09:00:00', 100],
      ])
    );
    expect(weeks).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 5]);
  });

  it('says of the last bar alone that its period is not over', () => {
    const chart = homeChart({
      answer: answer('date', [['2027-01-11T09:00:00', 5]]),
      step: 'week',
      title: 'Revenue',
      names: () => undefined,
      now: NOW,
    });
    const running = chart?.data.points.map(({ tip }) =>
      tip.includes('still running')
    );
    expect(running?.indexOf(true)).toBe(11);
    expect(running?.filter(Boolean)).toHaveLength(1);
  });

  it('has no bars when nothing falls in the time shown', () => {
    expect(
      bars('day', answer('date', [['2025-01-01T09:00:00', 1]]))
    ).toBeUndefined();
  });
});

it('puts the largest values first and adds up the rest', () => {
  const values = Array.from({ length: 12 }, (_, index): [string, number] => [
    `v${index}`,
    index + 1,
  ]);
  expect(bars('value', answer('text', values))).toEqual([
    12, 11, 10, 9, 8, 7, 6, 5, 10,
  ]);
});
