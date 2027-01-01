import type { CalendarEvent } from '@app/features/calendar/types';
import { calendarTaskOf } from '@app/features/calendar/utils/calendar-task-entity';
import { createClock } from '@app/features/daily-brief/primitives/clock';
import { displayAgentSessionTitle, t } from '@app/lib/i18n';
import { useUserId } from '@core/context/user';
import { type EntityData, isTaskEntity } from '@entity';
import type { TaskEntityWithProperties } from '@entity/types/entity';
import { type Accessor, createMemo } from 'solid-js';
import type { HomeListStatus } from '../bento/types';
import { agentItems, meetingItems, taskItems } from '../core/day-items';
import { combineLists } from '../core/home-list-state';
import { useHomeAgenda } from './home-agenda';
import { HOME_SESSIONS_INPUT } from './home-widget-inputs';
import {
  type HomeEntities,
  useHomeEntities,
  useMyOpenTasks,
} from './use-home-lists';

/** What today holds, read from the calendar, the tasks and the sessions. */
export type HomeDay = {
  now: Accessor<Date>;
  meetings: Accessor<ReturnType<typeof meetingItems>>;
  tasks: Accessor<ReturnType<typeof taskItems>>;
  agents: Accessor<ReturnType<typeof agentItems>>;
  /** What an item was made from, to open it. */
  eventOf: (id: string) => CalendarEvent | undefined;
  entityOf: (id: string) => EntityData | undefined;
  /** The state of the whole, given whether there is anything to show. */
  state: (hasRows: boolean) => { status: HomeListStatus; stale: boolean };
  /** When the part that was read longest ago was read. */
  checkedAt: Accessor<Date | undefined>;
  retry: () => void;
};

const earliest = (dates: readonly (Date | undefined)[]): Date | undefined => {
  const known = dates.filter((date): date is Date => date !== undefined);
  // Without the age of every part, the age of the whole is not known.
  if (known.length < dates.length) return undefined;
  return known.reduce((a, b) => (a < b ? a : b));
};

/** `also` is one more list the widget waits for. */
export function useHomeDay(also?: HomeEntities): HomeDay {
  const now = createClock();
  const userId = useUserId();
  const agenda = useHomeAgenda(now);
  // Soonest first, so what is due today is on the first page.
  const tasks = useMyOpenTasks(userId, [{ id: 'due_date_earliest' }]);
  const ownSession = (entity: EntityData) =>
    entity.type === 'agent_session' && entity.ownerId === userId();
  const sessions = useHomeEntities(
    () => HOME_SESSIONS_INPUT,
    () => ownSession
  );
  const parts = [tasks, sessions, ...(also ? [also] : [])];

  const meetings = createMemo(() =>
    meetingItems(
      agenda.events().map((event) => ({
        ...event,
        title: event.title || t('home.untitled'),
      })),
      now()
    )
  );
  const taskDay = createMemo(() =>
    taskItems(
      tasks
        .entities()
        .filter(isTaskEntity)
        .map((task) => {
          const { id, title, due, timed } = calendarTaskOf(
            task as TaskEntityWithProperties
          );
          return { id, title: title || t('home.untitled'), due, timed };
        }),
      now()
    )
  );
  const agents = createMemo(() =>
    agentItems(
      sessions.entities().map((session) => ({
        ...session,
        name: displayAgentSessionTitle(session.name),
      })),
      now()
    )
  );

  return {
    now,
    meetings,
    tasks: taskDay,
    agents,
    eventOf: (id) => agenda.events().find((event) => event.id === id),
    entityOf: (id) =>
      parts.flatMap((part) => part.entities()).find((item) => item.id === id),
    state: (hasRows) =>
      combineLists(
        [agenda, ...parts].map((part) => ({
          status: part.status(),
          stale: part.stale(),
        })),
        hasRows
      ),
    checkedAt: () =>
      earliest([agenda, ...parts].map((part) => part.checkedAt())),
    retry: () => {
      for (const part of [agenda, ...parts]) part.retry();
    },
  };
}
