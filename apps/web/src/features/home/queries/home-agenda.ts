import { useCalendarSources } from '@app/features/calendar/hooks/use-calendar-sources';
import type { CalendarEvent } from '@app/features/calendar/types';
import { useCalendarPreferences } from '@app/features/calendar/utils/preferences';
import { isOwnMeeting } from '@app/features/meetings/core/own-meeting';
import { agendaCalendarEvents } from '@app/features/meetings/queries/upcoming-calendar-events';
import { useUserId } from '@core/context/user';
import { fireAndForget } from '@core/util/fireAndForget';
import {
  createCalendarOccurrenceQueryRange,
  useCalendarOccurrencesQuery,
} from '@queries/calendar/occurrences';
import { queryReadyGate } from '@queries/gate';
import { addDays, startOfDay } from 'date-fns';
import { type Accessor, createMemo } from 'solid-js';
import type { HomeListStatus } from '../bento/types';

/** The days Home reads; the brief asks for the same ones. */
const AGENDA_DAYS = 7;

export type HomeAgenda = {
  /** The person's own events from this morning on, in no order. */
  events: Accessor<readonly CalendarEvent[]>;
  status: Accessor<HomeListStatus>;
  stale: Accessor<boolean>;
  checkedAt: Accessor<Date | undefined>;
  retry: () => void;
};

/** The person's own calendar for the coming days. */
export function useHomeAgenda(now: Accessor<Date>): HomeAgenda {
  const userId = useUserId();
  const [preferences] = useCalendarPreferences();
  const { sourceById, sourcesReady } = useCalendarSources();
  const today = createMemo(() => startOfDay(now()).getTime());
  const range = createMemo(() =>
    createCalendarOccurrenceQueryRange(
      new Date(today()),
      addDays(today(), AGENDA_DAYS)
    )
  );
  const query = useCalendarOccurrencesQuery(
    () => ({ userId: userId(), range: range() }),
    () => ({ enabled: Boolean(userId()) })
  );
  const answered = () => !query.isPlaceholderData && queryReadyGate(query);
  const events = createMemo(() => {
    if (query.isPlaceholderData || !queryReadyGate(query)) return [];
    return agendaCalendarEvents(query.data.items, {
      sourceById: sourceById(),
      isSourceVisible: (id) => !preferences.hiddenSourceIds.includes(id),
    }).filter(isOwnMeeting);
  });
  return {
    events,
    status: () => {
      if (answered() && sourcesReady()) return 'ready';
      return query.isError ? 'error' : 'loading';
    },
    stale: () => answered() && query.isError,
    checkedAt: () => (answered() ? new Date(query.dataUpdatedAt) : undefined),
    retry: () => fireAndForget(query.refetch(), 'home-agenda-retry'),
  };
}
