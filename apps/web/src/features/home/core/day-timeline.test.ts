import { describe, expect, it } from 'vitest';
import {
  type DayItem,
  dayBounds,
  dayOrder,
  dayWindow,
  hourTicks,
  packRows,
  placeInDay,
  withinDay,
} from './day-timeline';

const at = (hour: number, minute = 0, day = 11) =>
  new Date(2027, 0, day, hour, minute).getTime();
const now = new Date(at(12));

const item = (id: string, start: number, end = start): DayItem => ({
  id,
  kind: 'meeting',
  label: id,
  start,
  end,
  live: false,
  urgent: false,
});

describe('dayWindow', () => {
  it('shows the working day when nothing lies outside of it', () => {
    expect(dayWindow(now, [item('a', at(10), at(11))])).toEqual({
      from: at(8),
      to: at(20),
    });
  });

  it('opens to whole hours around an early and a late item and the clock', () => {
    expect(
      dayWindow(now, [item('a', at(6, 30)), item('b', at(21), at(22, 15))])
    ).toEqual({ from: at(6), to: at(23) });
    expect(dayWindow(new Date(at(23, 40)), []).to).toBe(at(0, 0, 12));
  });
});

describe('withinDay', () => {
  const day = dayBounds(now);

  it('cuts what runs over midnight and leaves out other days', () => {
    expect(withinDay(item('a', at(22, 0, 10), at(2)), day)).toMatchObject({
      start: at(0),
      end: at(2),
    });
    expect(withinDay(item('b', at(22, 0, 10), at(0)), day)).toBeUndefined();
    expect(withinDay(item('c', at(9, 0, 12)), day)).toBeUndefined();
    expect(withinDay(item('d', Number.NaN), day)).toBeUndefined();
  });

  it('keeps a deadline at the first minute of the day', () => {
    expect(withinDay(item('a', at(0)), day)).toBeDefined();
  });
});

describe('packRows', () => {
  const window = { from: at(8), to: at(20) };

  it('puts items that overlap below each other and reuses a free row', () => {
    const { placed, rows } = packRows(
      [
        item('a', at(9), at(11)),
        item('b', at(10), at(12)),
        item('c', at(11), at(13)),
      ],
      window,
      3
    );
    expect(rows).toBe(2);
    expect(placed.map(({ item, row }) => [item.id, row])).toEqual([
      ['a', 0],
      ['b', 1],
      ['c', 0],
    ]);
  });

  it('counts what has no room, the last ones given', () => {
    const { placed, hidden } = packRows(
      [item('a', at(9)), item('b', at(9)), item('c', at(9))],
      window,
      2
    );
    expect(placed.map(({ item }) => item.id)).toEqual(['a', 'b']);
    expect(hidden).toBe(1);
  });

  it('keeps a late deadline inside the day and wide enough to read', () => {
    const [late] = packRows([item('a', at(20))], window, 1).placed;
    expect(late!.left + late!.width).toBeCloseTo(100);
    expect(late!.width).toBeGreaterThan(10);
    expect(late!.lasts).toBe(0);
  });
});

it('marks fewer hours on a long day', () => {
  expect(hourTicks({ from: at(8), to: at(20) })).toHaveLength(11);
  expect(hourTicks({ from: at(0), to: at(0, 0, 12) })).toHaveLength(11);
});

it('places a time along the day', () => {
  expect(placeInDay(at(14), { from: at(8), to: at(20) })).toBe(50);
});

it('lists what is ahead or urgent before what is over', () => {
  const late = { ...item('late', at(9)), urgent: true };
  const order = dayOrder(
    [item('over', at(8), at(9)), item('next', at(15)), late],
    now
  );
  expect(order.map(({ id }) => id)).toEqual(['late', 'next', 'over']);
});
