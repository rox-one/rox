import { type CalendarEvent, TEAM_OOO_SOURCE_ID } from '../../calendar/types';

/** The person's own events: no teammate's, no focus time, no birthdays. */
export const isOwnMeeting = (
  event: Pick<
    CalendarEvent,
    'eventType' | 'teamProjection' | 'sourceCalendarIds'
  >
) =>
  (event.eventType ?? 'default') === 'default' &&
  !event.teamProjection &&
  !event.sourceCalendarIds.includes(TEAM_OOO_SOURCE_ID);
