import { expect, it } from 'vitest';
import { summarizeDay } from './day-summary';
import type { DayItem } from './day-timeline';

const at = (hour: number, day = 11) => new Date(2027, 0, day, hour);

it('counts only the work of today and puts late tasks first', () => {
  const item = (id: string, hour: number): DayItem => ({
    id,
    kind: 'meeting',
    label: id,
    start: at(hour - 1).getTime(),
    end: at(hour).getTime(),
    live: false,
    urgent: false,
  });
  const summary = summarizeDay({
    now: at(18),
    completed: [
      { id: 'today', name: 'today', updatedAt: at(0).toISOString() },
      {
        id: 'yesterday',
        name: 'yesterday',
        updatedAt: at(23, 10).toISOString(),
      },
      { id: 'unknown', name: 'unknown', updatedAt: null },
    ],
    meetings: [item('over', 18), item('ahead', 19)],
    tasks: {
      timed: [{ ...item('due', 17), kind: 'task' }],
      untimed: [{ id: 'late', kind: 'task', label: 'late', daysLate: 2 }],
    },
    agents: [],
  });
  expect(summary.done.map(({ id }) => id)).toEqual(['today']);
  expect(summary.left.map(({ id }) => id)).toEqual(['late', 'due']);
  expect(summary.meetingsOver).toBe(1);
});
