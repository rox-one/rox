import { formatLocale, t } from '@app/lib/i18n';
import { addDays, isSameDay } from 'date-fns';
import type { CalendarTimeFormat } from '../../calendar/types';
import { formatCompactCalendarTime } from '../../calendar/utils/time-format';
import type { UpcomingCalendarEvent } from './upcoming-calendar-events';

/**
 * When an upcoming event starts, as its row says it: "Now", a time today,
 * "Tomorrow · 3pm", or "Dec 9 · All day".
 */
export function upcomingEventWhen(
  call: Pick<UpcomingCalendarEvent, 'start' | 'allDay'>,
  now: Date,
  timeFormat: CalendarTimeFormat
): string {
  const start = new Date(
    call.allDay ? `${call.start.slice(0, 10)}T00:00:00` : call.start
  );
  let day: string;
  if (isSameDay(start, now)) {
    day = t('calendar.today');
  } else if (isSameDay(start, addDays(now, 1))) {
    day = t('calendar.tomorrow');
  } else {
    day = new Intl.DateTimeFormat(formatLocale(), {
      month: 'short',
      day: 'numeric',
    }).format(start);
  }
  if (call.allDay) {
    return t('calendar.upcomingAllDay', { day });
  }
  if (start <= now) {
    return t('calendar.upcomingNow');
  }
  const time = formatCompactCalendarTime(start, timeFormat);
  if (isSameDay(start, now)) {
    return time;
  }
  return t('calendar.upcomingDayTime', { day, time });
}
