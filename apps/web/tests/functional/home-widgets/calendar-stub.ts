import type {
  CalendarOccurrencesQuery,
  CalendarsQuery,
  SoupItemFieldsFragment,
} from '../../../src/lib/service-clients/service-storage/graphql/generated/graphql';

const CALENDAR_ID = '01a2f000-0000-7000-8000-0000000000c1';
const LINK_ID = '01a2f000-0000-7000-8000-000000000001';
const EPOCH = new Date(0).toISOString();

export type StubMeeting = {
  id: string;
  title: string;
  /** An instant, or a date for an event of whole days. */
  start: string;
  end: string;
  allDay?: boolean;
  /** When someone last edited it, which says nothing about when it is. */
  updatedAt?: string;
};

export type StubCall = { id: string; name: string; endedAt: string };

type Calendar = CalendarsQuery['user']['calendars'][number];
type Occurrence =
  CalendarOccurrencesQuery['user']['calendarOccurrences']['nodes'][number];

export const CALENDARS: Calendar[] = [
  {
    __typename: 'GraphqlCalendar',
    id: CALENDAR_ID,
    linkId: LINK_ID,
    emailAddress: 'viewer@example.com',
    provider: 'GOOGLE',
    name: 'Рабочий',
    color: '#7c5cff',
    customColor: null,
    isPrimary: true,
    isWritable: true,
    isSubscription: false,
    syncError: null,
    capabilities: {
      autoDecline: false,
      conferenceProvider: null,
      customRecurrence: true,
      emailReminders: true,
      removeConference: true,
      resetRsvp: true,
      guestPolicy: true,
    },
    defaultReminders: [],
  } as Calendar,
];

export function occurrence(
  viewer: string,
  { id, title, start, end, allDay, updatedAt }: StubMeeting
): Occurrence {
  const time = allDay
    ? {
        __typename: 'GraphqlAllDayEventTime' as const,
        startDate: start,
        endDate: end,
      }
    : {
        __typename: 'GraphqlTimedEventTime' as const,
        startsAt: start,
        endsAt: end,
        timeZone: null,
      };
  return {
    __typename: 'GraphqlCalendarOccurrence',
    id: `${id}:${start}`,
    eventId: id,
    linkId: LINK_ID,
    occurrenceKey: start,
    recurrenceId: null,
    isCancelled: false,
    overrideTitle: null,
    overrideDescription: null,
    overrideLocation: null,
    overrideColorId: null,
    overrideStatus: null,
    overrideAttendees: null,
    time,
    event: {
      __typename: 'GraphqlCalendarEvent',
      id,
      ownerId: viewer,
      linkId: LINK_ID,
      icalUid: id,
      calendarId: CALENDAR_ID,
      title,
      description: null,
      location: null,
      status: 'CONFIRMED',
      visibility: 'DEFAULT',
      transparency: 'OPAQUE',
      eventType: 'DEFAULT',
      recurrenceLines: [],
      organizerEmail: null,
      organizerName: null,
      creatorEmail: null,
      creatorName: null,
      colorId: null,
      conferenceUrl: null,
      conferenceProvider: null,
      sequence: 0,
      isReadOnly: false,
      isSnapshot: false,
      createdAt: EPOCH,
      updatedAt: updatedAt ?? EPOCH,
      sources: [],
      time,
      attendees: [],
      reminders: { useDefault: true, overrides: [] },
      guestPolicy: {
        canModify: false,
        canInviteOthers: true,
        canSeeOtherGuests: true,
      },
      viewerCan: {
        editDetails: true,
        inviteGuests: true,
        removeGuests: true,
        setGuestPolicy: true,
        rsvp: false,
        organize: true,
      },
    },
  } as Occurrence;
}

export const call = (viewer: string, { id, name, endedAt }: StubCall) =>
  ({
    __typename: 'GraphqlSoupCall',
    id,
    entityType: 'CALL',
    displayName: name,
    customName: name,
    channelName: null,
    callChannelId: null,
    createdBy: viewer,
    startedAt: endedAt,
    endedAt,
    isActive: false,
    status: 'ATTENDED',
    durationMs: 600_000,
    participants: [],
    guests: [],
    summary: null,
    createdAt: endedAt,
    updatedAt: endedAt,
    frecencyScore: null,
    isFavorited: false,
    properties: [],
    notifications: [],
    viewedAt: null,
  }) satisfies Partial<SoupItemFieldsFragment> & Record<string, unknown>;
