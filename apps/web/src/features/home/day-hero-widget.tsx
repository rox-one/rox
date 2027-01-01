import { useCalendarPreferences } from '@app/features/calendar/utils/preferences';
import { formatCompactCalendarTime } from '@app/features/calendar/utils/time-format';
import { openMeeting } from '@app/features/calendar-view/open-meeting';
import { useWorkOverview } from '@app/features/work-connections/use-work-overview';
import { formatLocale, t } from '@app/lib/i18n';
import { useUserId } from '@core/context/user';
import { getDisplayNameParts, tryRoxId } from '@core/user';
import { createMemo } from 'solid-js';
import { match } from 'ts-pattern';
import { DayFigures } from './components/DayFigures';
import { useHomeSurface, useWidgetState } from './context/home-surface-context';
import { dayPart, nextMeeting } from './core/day-hero';
import { summarizeDay } from './core/day-summary';
import { stageWork } from './core/work-stages';
import { useHomeNavigation } from './home-navigation';
import { useHomeDay } from './queries/home-day';
import { useMyCompletedTasks } from './queries/use-home-lists';

const ID = 'day-hero';

/** The day at a glance: a greeting and its four largest facts. */
export function DayHeroWidget() {
  const navigation = useHomeNavigation();
  const surface = useHomeSurface();
  const userId = useUserId();
  const [preferences] = useCalendarPreferences();
  const work = useWorkOverview();
  const completed = useMyCompletedTasks(userId);
  const day = useHomeDay(completed);

  const stages = createMemo(() => stageWork(work.feed(), day.now()));
  const summary = createMemo(() =>
    summarizeDay({
      now: day.now(),
      completed: completed.entities(),
      meetings: day.meetings().timed,
      tasks: day.tasks(),
      agents: day.agents(),
    })
  );
  const meeting = createMemo(() =>
    nextMeeting(day.meetings().timed, day.now())
  );
  const known = (sources: readonly ('sessions' | 'pullRequests')[]) =>
    sources.every((id) => {
      const status = work.sources[id].status();
      return status === 'ready' || status === 'off';
    });
  const dayKnown = () => day.state(false).status === 'ready';

  useWidgetState(ID, () =>
    known(['sessions', 'pullRequests']) && dayKnown() ? 'ready' : undefined
  );

  const greeting = () => {
    const id = userId();
    const name = id ? getDisplayNameParts(tryRoxId(id)).firstName : undefined;
    const text = match(dayPart(day.now()))
      .with('night', () => t('home.heroNight'))
      .with('morning', () => t('home.heroMorning'))
      .with('day', () => t('home.heroDay'))
      .with('evening', () => t('home.heroEvening'))
      .exhaustive();
    return name ? `${text}, ${name}` : text;
  };
  const date = () =>
    new Intl.DateTimeFormat(formatLocale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(day.now());
  const plan = () => {
    if (!dayKnown()) return undefined;
    const meetings = day.meetings().timed.length;
    const due = summary().left.length;
    const parts = [
      meetings > 0 && t('home.heroMeetings', { count: meetings }),
      due > 0 && t('home.heroDue', { count: due }),
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : t('home.heroFree');
  };

  const use = (open: () => void) => () => {
    surface.count(ID, 'open_item');
    open();
  };
  const openAgents = use(() => navigation.openSection('agents'));
  const openTasks = use(navigation.openMyTasks);
  const third = () => {
    const next = meeting();
    if (!next)
      return {
        value: dayKnown() ? String(summary().left.length) : undefined,
        label: t('home.heroLeft'),
        onOpen: openTasks,
      };
    return {
      value: formatCompactCalendarTime(
        new Date(next.start),
        preferences.timeFormat
      ),
      label: next.label,
      onOpen: use(() => {
        const event = day.eventOf(next.id);
        if (event) openMeeting(event);
      }),
    };
  };
  const count = (ready: boolean, value: number) =>
    ready ? String(value) : undefined;

  return (
    <section
      data-testid={`${ID}-widget`}
      aria-label={t('home.heroTitle')}
      class="@container/hero h-full"
    >
      <div class="flex h-full flex-col gap-4 py-1 @4xl/hero:flex-row @4xl/hero:items-center @4xl/hero:justify-between">
        <div class="min-w-0 px-1">
          <p class="text-sm text-ink-muted first-letter:uppercase">{date()}</p>
          <h2 class="py-1 text-3xl font-light tracking-tight text-ink wrap-break-word @2xl/hero:text-5xl">
            {greeting()}
          </h2>
          <p class="min-h-6 text-base text-ink-muted">{plan()}</p>
        </div>
        <DayFigures
          figures={[
            {
              value: count(
                known(['sessions', 'pullRequests']),
                stages().waiting.length
              ),
              label: t('home.factoryWaiting'),
              onOpen: openAgents,
            },
            {
              value: count(known(['sessions']), stages().working.length),
              label: t('home.factoryWorking'),
              onOpen: openAgents,
            },
            third(),
            {
              value: count(
                known(['sessions']) && completed.status() === 'ready',
                stages().done.length + summary().done.length
              ),
              label: t('home.factoryDone'),
              onOpen: openTasks,
            },
          ]}
        />
      </div>
    </section>
  );
}
