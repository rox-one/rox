import type { DayItem } from './day-timeline';

export type DayPart = 'night' | 'morning' | 'day' | 'evening';

export function dayPart(now: Date): DayPart {
  const hour = now.getHours();
  if (hour < 5) return 'night';
  if (hour < 12) return 'morning';
  return hour < 18 ? 'day' : 'evening';
}

/** The meeting that goes on, else the soonest one ahead today. */
export const nextMeeting = (
  meetings: readonly DayItem[],
  now: Date
): DayItem | undefined =>
  meetings
    .filter(({ live, start }) => live || start > now.getTime())
    .sort((a, b) => a.start - b.start)[0];
