import { relativeAge } from '@app/features/agents-view/core/format-age';
import type { CalendarEvent } from '@app/features/calendar/types';
import { useCalendarPreferences } from '@app/features/calendar/utils/preferences';
import { openMeeting } from '@app/features/calendar-view/open-meeting';
import { createClock } from '@app/features/daily-brief/primitives/clock';
import { upcomingEventWhen } from '@app/features/meetings/core/upcoming-event-when';
import { t } from '@app/lib/i18n';
import type { EntityData } from '@entity';
import PhoneIcon from '@icon/system/regular/phone.svg';
import { createMemo } from 'solid-js';
import { HomeWidgetFrame, HomeWidgetList } from './bento/HomeWidgetFrame';
import type { HomeListItem, HomeListState } from './bento/types';
import { useHomeSurface, useWidgetState } from './context/home-surface-context';
import {
  agendaInstant,
  agendaRows,
  shownStart,
  upcomingAgenda,
} from './core/agenda';
import { combineLists } from './core/home-list-state';
import { useHomeNavigation } from './home-navigation';
import {
  createRows,
  kindBadge,
  LIST_ROWS,
  wayTo,
} from './primitives/list-rows';
import { useHomeAgenda } from './queries/home-agenda';
import { HOME_CALLS_INPUT } from './queries/home-widget-inputs';
import { useHomeEntities } from './queries/use-home-lists';

const isCall = (entity: EntityData) => entity.type === 'call';

const callAge = (entity: EntityData) =>
  entity.updatedAt
    ? relativeAge(new Date(entity.updatedAt).getTime())
    : undefined;

/** The meetings ahead by when they start, then the latest calls. */
export function MeetingsWidget() {
  const navigation = useHomeNavigation();
  const surface = useHomeSurface();
  const [preferences] = useCalendarPreferences();
  const now = createClock();
  const agenda = useHomeAgenda(now);
  const calls = useHomeEntities(
    () => HOME_CALLS_INPUT,
    () => isCall
  );

  const callRows = createRows(
    calls,
    LIST_ROWS,
    (entity) => {
      surface.count('today-calendar', 'open_item');
      navigation.openEntity(entity);
    },
    { badge: kindBadge, detail: callAge }
  );

  const meetingRow = (event: CalendarEvent): HomeListItem => {
    const ongoing =
      !event.allDay && agendaInstant(event.start, false) <= now().getTime();
    return {
      id: event.id,
      label: event.title || t('home.untitled'),
      lead: () => (
        <span class="flex size-4 shrink-0 items-center justify-center">
          <span
            class="h-4 w-1 rounded-full"
            style={{ background: event.color ?? event.calendar.color }}
            aria-hidden="true"
          />
        </span>
      ),
      badge: ongoing ? t('home.meetingNow') : undefined,
      live: ongoing,
      detail: ongoing
        ? undefined
        : upcomingEventWhen(
            { start: shownStart(event, now()), allDay: event.allDay },
            now(),
            preferences.timeFormat
          ),
      onClick: () => {
        surface.count('today-calendar', 'open_item');
        openMeeting(event);
      },
      ledger: { kind: t('home.badgeMeeting') },
    };
  };

  const items = createMemo<HomeListItem[]>(() => {
    const meetings = upcomingAgenda(agenda.events(), now());
    const shown = agendaRows(LIST_ROWS, meetings.length, callRows.items.length);
    return [
      ...meetings.slice(0, shown.meetings).map(meetingRow),
      ...callRows.items.slice(0, shown.calls).map((row) => ({
        ...row,
        lead: () => (
          <PhoneIcon
            class="size-4 shrink-0 text-ink-muted"
            aria-hidden="true"
          />
        ),
      })),
    ];
  });
  const combined = createMemo(() =>
    combineLists(
      [
        { status: agenda.status(), stale: agenda.stale() },
        { status: calls.status(), stale: calls.stale() },
      ],
      items().length > 0
    )
  );
  const state: HomeListState = {
    get status() {
      return combined().status;
    },
    get stale() {
      return combined().stale;
    },
    get items() {
      return items();
    },
    retry: () => {
      agenda.retry();
      calls.retry();
    },
  };
  useWidgetState('today-calendar', () => {
    if (state.status !== 'ready')
      return state.status === 'error' ? 'error' : undefined;
    return items().length > 0 ? 'ready' : 'empty';
  });
  return (
    <HomeWidgetFrame
      id="today-calendar"
      checkedAt={agenda.checkedAt()}
      actions={[
        {
          label: wayTo('home.allMeetings'),
          onClick: () => navigation.openSection('calendar'),
        },
      ]}
    >
      <HomeWidgetList
        state={state}
        empty={t('home.meetingsEmpty')}
        emptyAction={{
          label: t('home.meetingsAction'),
          onClick: () => navigation.openSection('calendar'),
        }}
      />
    </HomeWidgetFrame>
  );
}
