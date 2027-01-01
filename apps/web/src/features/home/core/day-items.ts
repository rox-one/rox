import type { EntityData } from '@entity';
import { type AgendaTime, agendaInstant } from './agenda';
import { type DayItem, dayBounds, withinDay } from './day-timeline';
import { sessionStanding } from './session-standing';

/** An open task's due moment; `timed` is false for a whole day. */
export type TaskDue = {
  id: string;
  title: string;
  due: Date | undefined;
  timed: boolean;
};

/** Something of today without an hour: a whole day's event or deadline. */
export type UntimedItem = {
  id: string;
  kind: 'meeting' | 'task';
  label: string;
  /** Days a task is late, 0 when it is due today. */
  daysLate: number;
};

const present = <T>(value: T | undefined): value is T => value !== undefined;

export function meetingItems(
  events: readonly (AgendaTime & { id: string; title: string })[],
  now: Date
): { timed: DayItem[]; untimed: UntimedItem[] } {
  const day = dayBounds(now);
  const today = events
    .map((event) =>
      withinDay(
        {
          event,
          start: agendaInstant(event.start, event.allDay),
          end: agendaInstant(event.end, event.allDay),
        },
        day
      )
    )
    .filter(present);
  return {
    timed: today
      .filter(({ event }) => !event.allDay)
      .map(({ event, start, end }) => ({
        id: event.id,
        kind: 'meeting',
        label: event.title,
        start,
        end,
        live: start <= now.getTime() && now.getTime() < end,
        urgent: false,
      })),
    untimed: today
      .filter(({ event }) => event.allDay)
      .map(({ event }) => ({
        id: event.id,
        kind: 'meeting',
        label: event.title,
        daysLate: 0,
      })),
  };
}

/** Open tasks due today or earlier; those without an hour stand apart. */
export function taskItems(
  tasks: readonly TaskDue[],
  now: Date
): { timed: DayItem[]; untimed: UntimedItem[] } {
  const day = dayBounds(now);
  const timed: DayItem[] = [];
  const untimed: UntimedItem[] = [];
  for (const { id, title, due, timed: hasTime } of tasks) {
    const at = due?.getTime();
    if (at === undefined || Number.isNaN(at) || at >= day.to) continue;
    if (hasTime && at >= day.from) {
      timed.push({
        id,
        kind: 'task',
        label: title,
        start: at,
        end: at,
        live: false,
        urgent: at < now.getTime(),
      });
      continue;
    }
    const daysLate = Math.round(
      (day.from - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000
    );
    untimed.push({ id, kind: 'task', label: title, daysLate });
  }
  return { timed, untimed: untimed.sort((a, b) => b.daysLate - a.daysLate) };
}

const instant = (value: EntityData['updatedAt']) =>
  value ? new Date(value).getTime() : Number.NaN;

/**
 * Sessions worked on today. One of today lies from its start to its last work;
 * an older one is only known to have worked last, so it is a mark there.
 */
export function agentItems(
  sessions: readonly EntityData[],
  now: Date
): DayItem[] {
  const day = dayBounds(now);
  const weight = (item: DayItem) => (item.urgent ? 0 : item.live ? 1 : 2);
  return sessions
    .map((session): DayItem | undefined => {
      const standing = sessionStanding(session);
      if (!standing) return undefined;
      const live = standing === 'working';
      const last = live ? now.getTime() : instant(session.updatedAt);
      const began = instant(session.createdAt);
      return withinDay(
        {
          id: session.id,
          kind: 'agent',
          label: session.name,
          start: began >= day.from ? Math.min(began, last) : last,
          end: last,
          live,
          urgent: standing === 'waiting' || standing === 'failed',
        },
        day
      );
    })
    .filter(present)
    .sort((a, b) => weight(a) - weight(b) || b.end - a.end);
}
