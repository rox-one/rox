import { expect, it } from 'vitest';
import { dayPart, nextMeeting } from './day-hero';
import type { DayItem } from './day-timeline';

const at = (hour: number) => new Date(2027, 0, 11, hour);

const meeting = (id: string, from: number, to: number, now = 12): DayItem => ({
  id,
  kind: 'meeting',
  label: id,
  start: at(from).getTime(),
  end: at(to).getTime(),
  live: from <= now && now < to,
  urgent: false,
});

it('greets by the hour', () => {
  expect([4, 5, 11, 12, 17, 18, 23].map((hour) => dayPart(at(hour)))).toEqual([
    'night',
    'morning',
    'morning',
    'day',
    'day',
    'evening',
    'evening',
  ]);
});

it('takes the meeting that goes on, then the soonest ahead', () => {
  const over = meeting('over', 9, 10);
  const late = meeting('late', 16, 17);
  const soon = meeting('soon', 14, 15);
  const live = meeting('live', 11, 13);
  expect(nextMeeting([over, late, soon, live], at(12))?.id).toBe('live');
  expect(nextMeeting([over, late, soon], at(12))?.id).toBe('soon');
  expect(nextMeeting([over], at(12))).toBeUndefined();
});
