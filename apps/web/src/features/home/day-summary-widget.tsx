import { t } from '@app/lib/i18n';
import { useUserId } from '@core/context/user';
import { cn } from '@ui';
import { createMemo, For, Show } from 'solid-js';
import {
  HomeWidgetFrame,
  HomeWidgetList,
  HomeWidgetNotice,
} from './bento/HomeWidgetFrame';
import type { HomeListItem, HomeListState } from './bento/types';
import { useHomeSurface, useWidgetState } from './context/home-surface-context';
import { isEvening, summarizeDay } from './core/day-summary';
import { useHomeNavigation } from './home-navigation';
import { useHomeDay } from './queries/home-day';
import { useMyCompletedTasks } from './queries/use-home-lists';

/** Rows of each part; the number beside its name counts them all. */
const PART_ROWS = 4;

type SummaryPart = {
  title: string;
  count: number;
  /** Colors the number: what is done, what is left, what the agents did. */
  tone: string;
  items: HomeListItem[];
  none: string;
};

/** What the day brought: done, left for tomorrow, and the agents' work. */
export function DaySummaryWidget() {
  const navigation = useHomeNavigation();
  const surface = useHomeSurface();
  const completed = useMyCompletedTasks(useUserId());
  const day = useHomeDay(completed);

  const summary = createMemo(() =>
    summarizeDay({
      now: day.now(),
      completed: completed.entities(),
      meetings: day.meetings().timed,
      tasks: day.tasks(),
      agents: day.agents(),
    })
  );
  const row = (
    { id, label }: { id: string; label: string },
    more: Partial<HomeListItem> = {}
  ): HomeListItem => ({
    id,
    label,
    onClick: () => {
      surface.count('day-summary', 'open_item');
      const entity = day.entityOf(id);
      if (entity) navigation.openEntity(entity);
    },
    ...more,
  });

  const parts = (): SummaryPart[] => {
    const { done, left, agents } = summary();
    return [
      {
        title: t('home.summaryDone'),
        count: done.length,
        tone: 'bg-green-bg text-green-ink',
        items: done
          .slice(0, PART_ROWS)
          .map((task) =>
            row({ id: task.id, label: task.label || t('home.untitled') })
          ),
        none: t('home.summaryNoneDone'),
      },
      {
        title: isEvening(day.now())
          ? t('home.summaryCarry')
          : t('home.summaryLeft'),
        count: left.length,
        tone: 'bg-orange-bg text-orange-ink',
        items: left.slice(0, PART_ROWS).map((task) =>
          row(task, {
            detail:
              task.daysLate > 0
                ? t('home.dayLate', { count: task.daysLate })
                : t('home.summaryDueToday'),
          })
        ),
        none: t('home.summaryNoneLeft'),
      },
      {
        title: t('home.summaryAgents'),
        count: agents.length,
        tone: 'bg-violet-bg text-violet-ink',
        items: agents.slice(0, PART_ROWS).map((session) =>
          row(session, {
            // Mercury draws only a live badge; what needs the person is a detail.
            detail: session.urgent ? t('home.summaryNeedsYou') : undefined,
            badge: session.live ? t('home.sessionWorking') : undefined,
            live: session.live,
          })
        ),
        none: t('home.summaryNoneAgents'),
      },
    ];
  };

  const hasRows = () => parts().some(({ count }) => count > 0);
  const combined = createMemo(() =>
    day.state(hasRows() || summary().meetingsOver > 0)
  );
  // While nothing has arrived or the day is blank, one state for the whole.
  const whole: HomeListState = {
    get status() {
      return combined().status;
    },
    items: [],
    retry: day.retry,
  };
  useWidgetState('day-summary', () => {
    const { status } = combined();
    if (status !== 'ready') return status === 'error' ? 'error' : undefined;
    return hasRows() ? 'ready' : 'empty';
  });

  return (
    <HomeWidgetFrame
      id="day-summary"
      meta={
        combined().status === 'ready' && summary().meetingsOver > 0
          ? t('home.summaryMeetings', { count: summary().meetingsOver })
          : undefined
      }
      checkedAt={day.checkedAt()}
      actions={[
        { label: t('home.summaryTasks'), onClick: navigation.openMyTasks },
      ]}
    >
      <Show
        when={combined().status === 'ready' && hasRows()}
        fallback={
          <HomeWidgetList state={whole} empty={t('home.summaryEmpty')} />
        }
      >
        <Show when={combined().stale}>
          <p role="status" class="px-2 pb-1 text-xs text-ink-muted">
            {t('home.refreshFailed')}
          </p>
        </Show>
        <div class="@container/summary">
          <div class="grid grid-cols-1 gap-3 @2xl/summary:grid-cols-3">
            <For each={parts()}>
              {(part) => (
                <div class="min-w-0">
                  <h3 class="flex items-center gap-2 px-2 pb-1 text-xs text-ink-muted">
                    <span
                      class={cn(
                        'min-w-6 rounded-md px-1.5 py-0.5 text-center text-sm font-semibold tabular-nums',
                        part.tone
                      )}
                    >
                      {part.count}
                    </span>
                    {part.title}
                  </h3>
                  <Show
                    when={part.items.length > 0}
                    fallback={<HomeWidgetNotice text={part.none} />}
                  >
                    <HomeWidgetList
                      state={{
                        status: 'ready',
                        items: part.items,
                        retry: day.retry,
                      }}
                      empty={part.none}
                    />
                  </Show>
                </div>
              )}
            </For>
          </div>
        </div>
      </Show>
    </HomeWidgetFrame>
  );
}
