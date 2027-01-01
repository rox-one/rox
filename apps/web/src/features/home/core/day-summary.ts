import type { EntityData } from '@entity';
import type { taskItems } from './day-items';
import { type DayItem, dayBounds } from './day-timeline';

/** From this hour on, what is not done is for another day. */
const EVENING_HOUR = 17;

export const isEvening = (now: Date): boolean => now.getHours() >= EVENING_HOUR;

export type DaySummary = {
  done: { id: string; label: string }[];
  /** Open tasks due today or earlier, the latest ones first. */
  left: { id: string; label: string; daysLate: number }[];
  /** The agents' sessions of today, those that wait for the person first. */
  agents: DayItem[];
  meetingsOver: number;
};

/**
 * What a day brought. A completed task counts for the day it changed last,
 * because the list does not say when it was completed.
 */
export function summarizeDay({
  now,
  completed,
  meetings,
  tasks,
  agents,
}: {
  now: Date;
  completed: readonly Pick<EntityData, 'id' | 'name' | 'updatedAt'>[];
  meetings: readonly DayItem[];
  tasks: ReturnType<typeof taskItems>;
  agents: readonly DayItem[];
}): DaySummary {
  const today = dayBounds(now).from;
  return {
    done: completed
      .filter(
        ({ updatedAt }) => updatedAt && new Date(updatedAt).getTime() >= today
      )
      .map(({ id, name }) => ({ id, label: name })),
    left: [
      ...tasks.untimed.map(({ id, label, daysLate }) => ({
        id,
        label,
        daysLate,
      })),
      ...tasks.timed.map(({ id, label }) => ({ id, label, daysLate: 0 })),
    ],
    agents: [...agents],
    meetingsOver: meetings.filter(({ end }) => end <= now.getTime()).length,
  };
}
