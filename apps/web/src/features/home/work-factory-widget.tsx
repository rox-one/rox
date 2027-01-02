import { compactAge } from '@app/features/agents-view/core/format-age';
import { createClock } from '@app/features/daily-brief/primitives/clock';
import { connectionName } from '@app/features/work-connections/components/connection-identity';
import type {
  WorkItem,
  WorkSourceId,
} from '@app/features/work-connections/core/work';
import { useOpenConnect } from '@app/features/work-connections/use-open-connect';
import { useWorkConnections } from '@app/features/work-connections/use-work-connections';
import { useWorkOverview } from '@app/features/work-connections/use-work-overview';
import { formatLocale, type TranslationKey, t } from '@app/lib/i18n';
import { openExternalUrl } from '@core/util/url';
import { Button } from '@ui';
import { createMemo, For, Show } from 'solid-js';
import { match } from 'ts-pattern';
import { HomeWidgetFrame, HomeWidgetList } from './bento/HomeWidgetFrame';
import type { HomeListState } from './bento/types';
import { WorkConnections } from './components/WorkConnections';
import { type WorkCard, WorkStages } from './components/WorkStages';
import { useHomeSurface, useWidgetState } from './context/home-surface-context';
import {
  type PullRequestNote,
  pullRequestNote,
  stageWork,
  WORK_STAGES,
  type WorkStage,
} from './core/work-stages';
import { useHomeNavigation } from './home-navigation';
import { SessionAskRow } from './session-ask';

const ID = 'work-factory';

/** The sources the stages are made of. */
const SOURCES = [
  'sessions',
  'pullRequests',
] as const satisfies readonly WorkSourceId[];

const SOURCE_FAILED = {
  sessions: 'home.factoryAgentsFailed',
  pullRequests: 'home.factoryRequestsFailed',
} as const satisfies Record<(typeof SOURCES)[number], TranslationKey>;

const PR_NOTE: Record<
  PullRequestNote,
  { text: TranslationKey; tone: NonNullable<WorkCard['note']>['tone'] }
> = {
  conflicts: { text: 'home.factoryConflicts', tone: 'bad' },
  changes_requested: { text: 'home.factoryChanges', tone: 'bad' },
  approved: { text: 'home.factoryApproved', tone: 'good' },
  your_review: { text: 'home.factoryYourReview', tone: 'muted' },
  checks_failed: { text: 'home.factoryChecksFailed', tone: 'bad' },
  checks_running: { text: 'home.factoryChecksRunning', tone: 'muted' },
  draft: { text: 'home.factoryDraft', tone: 'muted' },
  review_awaited: { text: 'home.factoryReviewAwaited', tone: 'muted' },
};

const NOTHING = {
  waiting: 'home.factoryNoneWaiting',
  working: 'home.factoryNoneWorking',
  checking: 'home.factoryNoneChecking',
  done: 'home.factoryNoneDone',
} as const satisfies Record<WorkStage, TranslationKey>;

function toCard(item: WorkItem, now: Date): WorkCard {
  const at = item.updatedAt ? Date.parse(item.updatedAt) : 0;
  const age = at
    ? compactAge(at, now.getTime(), formatLocale()) || undefined
    : undefined;
  return match(item)
    .with(
      { kind: 'session' },
      (session): WorkCard => ({
        item: session,
        age,
        source:
          session.agentName ||
          (session.connectionId && connectionName(session.connectionId)) ||
          t('home.badgeAgent'),
        note:
          session.standing === 'failed'
            ? { text: t('home.factorySessionFailed'), tone: 'bad' }
            : undefined,
      })
    )
    .with({ kind: 'pull_request' }, (pr): WorkCard => {
      const note = PR_NOTE[pullRequestNote(pr)];
      return {
        item: pr,
        age,
        source: `${pr.repository} #${pr.number}`,
        note: { text: t(note.text), tone: note.tone },
      };
    })
    .with(
      { kind: 'issue' },
      (issue): WorkCard => ({
        item: issue,
        age,
        source: `${issue.repository} #${issue.number}`,
      })
    )
    .exhaustive();
}

/**
 * The person's agents and pull requests in one line of production: what waits
 * for them, what runs, what is checked and what is done today.
 */
export function WorkFactoryWidget() {
  const navigation = useHomeNavigation();
  const surface = useHomeSurface();
  const now = createClock();
  const work = useWorkOverview();
  const connections = useWorkConnections();
  const openConnect = useOpenConnect();

  const stages = createMemo(() => stageWork(work.feed(), now()));
  const cards = createMemo(() => {
    const at = now();
    const draw = (stage: WorkStage) =>
      stages()[stage].map((item) => toCard(item, at));
    return {
      waiting: draw('waiting'),
      working: draw('working'),
      checking: draw('checking'),
      done: draw('done'),
    };
  });
  const hasWork = () => WORK_STAGES.some((stage) => stages()[stage].length > 0);
  const failed = () =>
    SOURCES.filter((id) => work.sources[id].status() === 'error');
  const loading = () =>
    !hasWork() && SOURCES.some((id) => work.sources[id].status() === 'loading');

  useWidgetState(ID, () => {
    if (loading()) return undefined;
    if (hasWork()) return 'ready';
    return failed().length > 0 ? 'error' : 'empty';
  });

  // "Nothing" is said only of a source that answered.
  const emptyText = (stage: WorkStage): string | undefined => {
    const source = stage === 'checking' ? 'pullRequests' : 'sessions';
    return match(work.sources[source].status())
      .with('ready', () => t(NOTHING[stage]))
      .with('off', () => t('home.factoryHostOff'))
      .with('error', () => t('home.factoryNotLoaded'))
      .with('loading', () => undefined)
      .exhaustive();
  };
  const waiting: HomeListState = { status: 'loading', items: [] };
  const open = (item: WorkItem) => {
    surface.count(ID, 'open_item');
    // Rox keeps its own copy of GitHub's pull requests only.
    if (item.connectionId === 'gitlab' && item.kind !== 'session') {
      openExternalUrl(item.url);
      return;
    }
    navigation.openContent({
      type: item.kind === 'session' ? 'agent' : 'pr',
      id: item.id,
    });
  };
  const openAgents = () => navigation.openSection('agents');

  return (
    <HomeWidgetFrame
      id={ID}
      actions={[
        { label: t('home.openAgents'), onClick: openAgents },
        {
          label: t('home.factoryReviews'),
          onClick: () => navigation.openSection('reviews'),
        },
      ]}
    >
      <div class="px-2 pb-1 mercury:pt-3">
        <WorkConnections connections={connections()} onOpen={openConnect} />
        <For each={failed()}>
          {(id) => (
            <div role="alert" class="flex flex-wrap items-center gap-2 pb-3">
              <span class="text-sm text-ink">{t(SOURCE_FAILED[id])}</span>
              <Button
                variant="secondary"
                size="xs"
                onClick={() => work.sources[id].retry()}
              >
                {t('home.retry')}
              </Button>
            </div>
          )}
        </For>
        <Show
          when={!loading()}
          fallback={<HomeWidgetList state={waiting} empty="" />}
        >
          <WorkStages
            stages={cards()}
            titles={{
              waiting: t('home.factoryWaiting'),
              working: t('home.factoryWorking'),
              checking: t('home.factoryChecking'),
              done: t('home.factoryDone'),
            }}
            empty={emptyText}
            more={(stage) =>
              stage === 'checking' && work.sources.pullRequests.hasMore()
            }
            below={(item) => (
              <Show
                when={item.kind === 'session' && item.standing === 'waiting'}
              >
                <SessionAskRow id={item.id} widget={ID} inCard />
              </Show>
            )}
            onOpen={open}
          />
        </Show>
      </div>
    </HomeWidgetFrame>
  );
}
