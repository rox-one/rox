import type { CalendarEvent } from '@app/features/calendar/types';
import { createCalendarOccurrenceQueryRange } from '@queries/calendar/occurrences';
import { addDays, startOfDay } from 'date-fns';
import { openCalendarView } from './calendar-navigation';

/** Opens the calendar on a meeting's day with the meeting selected. */
export function openMeeting(
  event: Pick<CalendarEvent, 'eventId' | 'occurrenceKey' | 'start' | 'allDay'>
) {
  const day = startOfDay(
    event.allDay ? `${event.start}T00:00:00` : event.start
  );
  openCalendarView({
    eventId: event.eventId,
    occurrenceKey: event.occurrenceKey,
    range: createCalendarOccurrenceQueryRange(day, addDays(day, 1)),
  });
}
