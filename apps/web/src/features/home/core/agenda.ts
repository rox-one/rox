import { format } from 'date-fns';

/** When something is on the calendar. An all-day one carries dates alone. */
export type AgendaTime = { start: string; end: string; allDay: boolean };

/** The instant a calendar time names; a date is the start of that local day. */
export const agendaInstant = (value: string, allDay: boolean): number =>
  Date.parse(allDay ? `${value.slice(0, 10)}T00:00:00` : value);

/** What is still on or yet to come, soonest first; a day's event comes last
 * among those of its day, since it has no time to be at. */
export function upcomingAgenda<Event extends AgendaTime>(
  events: readonly Event[],
  now: Date
): Event[] {
  const today = new Date(now).setHours(0, 0, 0, 0);
  const place = (event: Event) => {
    const start = agendaInstant(event.start, event.allDay);
    if (!event.allDay) return start;
    return new Date(Math.max(start, today)).setHours(23, 59, 59, 999);
  };
  return events
    .filter((event) => agendaInstant(event.end, event.allDay) > now.getTime())
    .map((event) => ({ event, place: place(event) }))
    .filter(({ place }) => Number.isFinite(place))
    .sort((a, b) => a.place - b.place)
    .map(({ event }) => event);
}

/** When to say an event is: one of whole days that began earlier is today's. */
export function shownStart(event: AgendaTime, now: Date): string {
  if (!event.allDay) return event.start;
  const today = format(now, 'yyyy-MM-dd');
  const start = event.start.slice(0, 10);
  return start < today ? today : start;
}

/** How many of a widget's rows are meetings: calls keep up to two of them. */
export function agendaRows(
  rows: number,
  meetings: number,
  calls: number
): { meetings: number; calls: number } {
  const kept = Math.min(calls, 2);
  const shown = Math.min(meetings, rows - kept);
  return { meetings: shown, calls: Math.min(calls, rows - shown) };
}
