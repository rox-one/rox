import { useCalendarPreferences } from '@app/features/calendar/utils/preferences';
import { formatCompactCalendarTime } from '@app/features/calendar/utils/time-format';
import { openMeeting } from '@app/features/calendar-view/open-meeting';
import { t } from '@app/lib/i18n';
import { cn } from '@ui';
import { createMemo, For, Show } from 'solid-js';
import { match } from 'ts-pattern';
import { HomeWidgetFrame, HomeWidgetList } from './bento/HomeWidgetFrame';
import type { HomeListItem, HomeListState } from './bento/types';
import { type DayLane, DayStrip } from './components/DayStrip';
import { useHomeSurface, useWidgetState } from './context/home-surface-context';
import type { UntimedItem } from './core/day-items';
import { type DayItem, dayOrder, dayWindow } from './core/day-timeline';
import { useHomeNavigation } from './home-navigation';
import { useHomeDay } from './queries/home-day';

const MAX_UNTIMED = 5;
/** Rows of the list a narrow widget shows in place of the lanes. */
const MAX_ROWS = 8;

const kindLabel = (kind: DayItem['kind']) =>
  match(kind)
    .with('meeting', () => t('home.badgeMeeting'))
    .with('task', () => t('home.dayTask'))
    .with('agent', () => t('home.badgeAgent'))
    .exhaustive();

/** Meetings, deadlines and the agents' work of today on one scale. */
export function DayTimelineWidget() {
  const navigation = useHomeNavigation();
  const surface = useHomeSurface();
  const [preferences] = useCalendarPreferences();
  const day = useHomeDay();

  const untimed = createMemo(() => [
    ...day.tasks().untimed,
    ...day.meetings().untimed,
  ]);
  const timed = createMemo(() => [
    ...day.meetings().timed,
    ...day.tasks().timed,
    ...day.agents(),
  ]);
  const window = createMemo(() => dayWindow(day.now(), timed()));

  const time = (at: number) =>
    formatCompactCalendarTime(new Date(at), preferences.timeFormat);
  const range = (item: DayItem) =>
    item.end > item.start
      ? `${time(item.start)} – ${time(item.end)}`
      : time(item.start);
  const open = (item: Pick<DayItem, 'id' | 'kind'>) => {
    surface.count('day-timeline', 'open_item');
    if (item.kind === 'meeting') {
      const event = day.eventOf(item.id);
      if (event) openMeeting(event);
      return;
    }
    const entity = day.entityOf(item.id);
    if (entity) navigation.openEntity(entity);
  };

  const lanes = (): DayLane[] => [
    {
      kind: 'meeting',
      title: t('home.dayMeetings'),
      items: day.meetings().timed,
      maxRows: 3,
      openAll: () => navigation.openSection('calendar'),
    },
    {
      kind: 'task',
      title: t('home.dayDeadlines'),
      items: day.tasks().timed,
      maxRows: 3,
      openAll: navigation.openMyTasks,
    },
    {
      kind: 'agent',
      title: t('home.dayAgents'),
      items: day.agents(),
      maxRows: 3,
      openAll: () => navigation.openSection('agents'),
    },
  ];

  const rows = createMemo<HomeListItem[]>(() =>
    dayOrder(timed(), day.now())
      .slice(0, MAX_ROWS)
      .map((item) => ({
        id: item.id,
        label: item.label,
        badge: item.live ? t('home.meetingNow') : kindLabel(item.kind),
        live: item.live,
        detail: range(item),
        onClick: () => open(item),
        ledger: { kind: kindLabel(item.kind) },
      }))
  );
  const combined = createMemo(() =>
    day.state(timed().length + untimed().length > 0)
  );
  // The lanes stand also on an empty day: the scale and the clock say so.
  const list: HomeListState = {
    get status() {
      return combined().status;
    },
    get stale() {
      return combined().stale;
    },
    get items() {
      return rows();
    },
    retry: day.retry,
  };
  useWidgetState('day-timeline', () => {
    const { status } = combined();
    if (status !== 'ready') return status === 'error' ? 'error' : undefined;
    return timed().length + untimed().length > 0 ? 'ready' : 'empty';
  });

  return (
    <HomeWidgetFrame
      id="day-timeline"
      checkedAt={day.checkedAt()}
      actions={[
        {
          label: t('home.dayOpenCalendar'),
          onClick: () => navigation.openSection('calendar'),
        },
      ]}
    >
      <div class="@container/day flex min-h-0 flex-1 flex-col">
        <Show when={combined().status === 'ready' && untimed().length > 0}>
          <UntimedRow
            items={untimed()}
            open={open}
            all={navigation.openMyTasks}
          />
        </Show>
        <Show
          when={combined().status === 'ready' && timed().length > 0}
          fallback={
            <HomeWidgetList
              state={list}
              empty={
                untimed().length > 0 ? t('home.dayNoHours') : t('home.dayEmpty')
              }
            />
          }
        >
          <div class="hidden @2xl/day:block">
            <Show when={combined().stale}>
              <p role="status" class="px-2 pb-1 text-xs text-ink-muted">
                {t('home.refreshFailed')}
              </p>
            </Show>
            <DayStrip
              now={day.now()}
              nowLabel={t('home.meetingNow')}
              window={window()}
              lanes={lanes()}
              timeOf={time}
              describe={(item) =>
                `${kindLabel(item.kind)}: ${item.label}, ${range(item)}`
              }
              moreLabel={(count) => t('home.dayMore', { count })}
              open={open}
            />
          </div>
          <div class="@2xl/day:hidden">
            <HomeWidgetList state={list} empty={t('home.dayEmpty')} />
          </div>
        </Show>
      </div>
    </HomeWidgetFrame>
  );
}

/** What belongs to today without an hour, late tasks first. */
function UntimedRow(props: {
  items: readonly UntimedItem[];
  open: (item: UntimedItem) => void;
  all: () => void;
}) {
  return (
    <div class="flex flex-wrap items-center gap-1 px-2 pb-2">
      <span class="mr-1 text-xs text-ink-muted">{t('home.dayUntimed')}</span>
      <For each={props.items.slice(0, MAX_UNTIMED)}>
        {(item) => (
          <button
            type="button"
            onClick={() => props.open(item)}
            class={cn(
              'flex min-h-6 max-w-64 items-center gap-1.5 rounded-md px-2 text-xs outline-none hover:brightness-95 focus-visible:outline-2 focus-visible:outline-edge-focus touch:min-h-11',
              item.daysLate > 0 && 'bg-failure-bg text-failure-ink',
              item.daysLate === 0 &&
                (item.kind === 'task'
                  ? 'bg-green-bg text-green-ink'
                  : 'bg-orange-bg text-orange-ink')
            )}
          >
            <span class="truncate">{item.label}</span>
            <Show when={item.daysLate > 0}>
              <span class="shrink-0 font-medium">
                {t('home.dayLate', { count: item.daysLate })}
              </span>
            </Show>
          </button>
        )}
      </For>
      <Show when={props.items.length > MAX_UNTIMED}>
        <button
          type="button"
          onClick={() => props.all()}
          class="min-h-6 rounded-md px-1.5 text-xs text-ink-muted outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-edge-focus touch:min-h-11"
        >
          {t('home.dayMore', { count: props.items.length - MAX_UNTIMED })}
        </button>
      </Show>
    </div>
  );
}
