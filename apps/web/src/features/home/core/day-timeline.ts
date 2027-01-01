const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** The hours a day shows even when nothing is planned in them. */
const WORKDAY = { from: 8, to: 20 };

/** The least time a block takes up, so that its name can be read. */
const LEGIBLE = 80 * MINUTE;

export type DayItemKind = 'meeting' | 'task' | 'agent';

/** Something of today that has a place on the clock. */
export type DayItem = {
  /** Unique over all kinds. */
  id: string;
  kind: DayItemKind;
  label: string;
  /** Epoch milliseconds; a deadline starts and ends at once. */
  start: number;
  end: number;
  /** Goes on right now. */
  live: boolean;
  /** Its time has passed with the work not done, or an agent waits. */
  urgent: boolean;
};

export type DayWindow = { from: number; to: number };

/** Both ends of the local day `at` lies in, also on a day of 23 hours. */
export function dayBounds(at: Date): DayWindow {
  const from = new Date(at);
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  return { from: from.getTime(), to: to.getTime() };
}

const atHour = (day: number, hour: number) => new Date(day).setHours(hour);

/** The part of an item that lies in the day, or nothing. */
export function withinDay<Item extends { start: number; end: number }>(
  item: Item,
  day: DayWindow
): Item | undefined {
  if (!Number.isFinite(item.start) || !Number.isFinite(item.end))
    return undefined;
  if (item.end < day.from || item.start >= day.to) return undefined;
  const start = Math.max(item.start, day.from);
  const end = Math.max(start, Math.min(item.end, day.to));
  // What ended at midnight belongs to yesterday.
  if (end === day.from && item.start < day.from) return undefined;
  return { ...item, start, end };
}

/** Whole hours from the earliest thing of the day to the latest one. */
export function dayWindow(now: Date, items: readonly DayItem[]): DayWindow {
  const day = dayBounds(now);
  const times = [
    now.getTime(),
    ...items.flatMap(({ start, end }) => [start, end]),
  ];
  const first = new Date(Math.min(...times)).setMinutes(0, 0, 0);
  const last = new Date(Math.max(...times)).setMinutes(0, 0, 0) + HOUR;
  return {
    from: Math.max(day.from, Math.min(first, atHour(day.from, WORKDAY.from))),
    to: Math.min(day.to, Math.max(last, atHour(day.from, WORKDAY.to))),
  };
}

/** The hours to mark, every other one when the day is long. */
export function hourTicks({ from, to }: DayWindow): number[] {
  const step = (to - from) / HOUR > 13 ? 2 : 1;
  const ticks: number[] = [];
  for (let at = from + step * HOUR; at < to; at += step * HOUR) ticks.push(at);
  return ticks;
}

/** How far along the window a time lies, from 0 to 100. */
export const placeInDay = (at: number, { from, to }: DayWindow): number =>
  Math.min(100, Math.max(0, ((at - from) / (to - from)) * 100));

export type PlacedItem = {
  item: DayItem;
  row: number;
  /** Percent of the window. */
  left: number;
  width: number;
  /** The share of the block its own time takes, from its left edge. */
  lasts: number;
};

/**
 * Lays one kind's items in rows where none covers another. The first ones get
 * their place first, so pass the most important ones first; what finds no room
 * in `maxRows` is counted in `hidden`.
 */
export function packRows(
  items: readonly DayItem[],
  window: DayWindow,
  maxRows: number
): { placed: PlacedItem[]; rows: number; hidden: number } {
  const rows: { start: number; end: number }[][] = [];
  const placed: PlacedItem[] = [];
  for (const item of items) {
    const length = Math.max(item.end - item.start, LEGIBLE);
    // Near the end of the day a short block grows to the left.
    const start = Math.max(
      window.from,
      Math.min(item.start, window.to - length)
    );
    const end = Math.min(window.to, start + length);
    const fits = (taken: { start: number; end: number }[]) =>
      taken.every((other) => end <= other.start || start >= other.end);
    let row = rows.findIndex(fits);
    if (row === -1) {
      if (rows.length >= maxRows) continue;
      row = rows.push([]) - 1;
    }
    rows[row]!.push({ start, end });
    const left = placeInDay(start, window);
    placed.push({
      item,
      row,
      left,
      width: placeInDay(end, window) - left,
      lasts: Math.min(100, ((item.end - item.start) / (end - start)) * 100),
    });
  }
  return {
    placed: placed.sort((a, b) => a.item.start - b.item.start),
    rows: rows.length,
    hidden: items.length - placed.length,
  };
}

/** What is going on or ahead first, then what is over, each by its time. */
export function dayOrder(items: readonly DayItem[], now: Date): DayItem[] {
  const over = (item: DayItem) =>
    !item.live && !item.urgent && item.end < now.getTime();
  return [...items].sort(
    (a, b) => Number(over(a)) - Number(over(b)) || a.start - b.start
  );
}
