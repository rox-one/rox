import { agentConversationsSoupInput } from '@app/features/agents-view/queries/agent-conversations-query';
import {
  type HomeEntities,
  useHomeEntities,
} from '@app/features/home/queries/use-home-lists';
import { useConnectedRepositories } from '@app/features/reviews-view/queries/use-connected-repositories';
import {
  MAX_ISSUE_REPOSITORIES,
  useGithubIssuesQuery,
} from '@app/features/reviews-view/queries/use-github-issues-query';
import { useReviewsFacetsQuery } from '@app/features/reviews-view/queries/use-reviews-facets-query';
import { useReviewsMergeabilityQuery } from '@app/features/reviews-view/queries/use-reviews-mergeability-query';
import { reviewsSoupInput } from '@app/features/reviews-view/queries/use-reviews-query';
import { DEFAULT_REVIEWS_FILTERS } from '@app/features/reviews-view/reviews-types';
import { useUserId } from '@core/context/user';
import { fireAndForget } from '@core/util/fireAndForget';
import { type EntityData, isGithubPrEntity } from '@entity';
import { useAgentsQuery } from '@queries/agents/agents';
import { isPairedRuntime } from '@queries/agents/paired-runtime';
import { useGithubLinkStatusQuery } from '@queries/auth/github-link';
import { queryReadyGate } from '@queries/gate';
import { useHarnessesQuery } from '@queries/harnesses/harnesses';
import { type Accessor, createMemo } from 'solid-js';
import type {
  WorkAgent,
  WorkIssue,
  WorkItem,
  WorkPullRequest,
  WorkSession,
  WorkSource,
  WorkSourceId,
  WorkSourceStatus,
} from './core/work';
import { countSessions, joinStatuses, orderWork } from './core/work-feed';
import {
  connectionOfHarness,
  type GithubViewer,
  toWorkIssue,
  toWorkPullRequest,
  toWorkSession,
} from './queries/to-work-item';
import { useGitlabWork } from './queries/use-gitlab-work';

export type WorkOverview = {
  agents: Accessor<WorkAgent[]>;
  sessions: Accessor<WorkSession[]>;
  pullRequests: Accessor<WorkPullRequest[]>;
  issues: Accessor<WorkIssue[]>;
  /** Sessions, pull requests and issues in one order. */
  feed: Accessor<WorkItem[]>;
  /** Each source loads and fails on its own. */
  sources: Record<WorkSourceId, WorkSource>;
};

const SURFACE = 'work-overview';

/** The same kind of work on several hosts; a retry asks only who failed. */
const joinSources = (...hosts: WorkSource[]): WorkSource => ({
  status: () => joinStatuses(hosts.map((host) => host.status())),
  hasMore: () => hosts.some((host) => host.hasMore()),
  retry: () => {
    for (const host of hosts) if (host.status() === 'error') host.retry();
  },
});

const isSession = (entity: EntityData) => entity.type === 'agent_session';

const fromList = (list: HomeEntities): WorkSource => ({
  status: list.status,
  hasMore: list.hasMore,
  retry: list.retry,
});

function useAgentWork() {
  const userId = useUserId();
  const input = createMemo(() => {
    const ownerId = userId();
    return ownerId
      ? agentConversationsSoupInput(ownerId, { showUnlistedRuns: false })
      : undefined;
  });
  const list = useHomeEntities(input, () => isSession);
  const harnesses = useHarnessesQuery();
  const programs = createMemo(
    (): Partial<Record<string, string>> =>
      queryReadyGate(harnesses)
        ? Object.assign(
            {},
            ...harnesses.data.map((harness) => harness.agent_programs)
          )
        : {}
  );
  const sessions = createMemo(() =>
    list
      .entities()
      .flatMap((entity) =>
        entity.type === 'agent_session' && !entity.archivedAt
          ? [toWorkSession(entity, programs()[entity.botId])]
          : []
      )
  );

  const saved = useAgentsQuery();
  const machineOnline = (harnessId: string | null | undefined) =>
    queryReadyGate(harnesses)
      ? harnesses.data.find(({ id }) => id === harnessId)?.connected
      : undefined;
  const agents = createMemo(() =>
    countSessions(
      queryReadyGate(saved)
        ? saved.data.map((agent) => ({
            id: agent.bot.id,
            name: agent.bot.name,
            connectionId: connectionOfHarness(
              agent.harness,
              programs()[agent.bot.id]
            ),
            online: isPairedRuntime(agent.harness)
              ? machineOnline(agent.harness_id)
              : undefined,
          }))
        : [],
      sessions()
    )
  );
  const agentsStatus = (): WorkSourceStatus => {
    if (queryReadyGate(saved)) return 'ready';
    return saved.isError ? 'error' : 'loading';
  };
  return {
    sessions,
    agents,
    sessionsSource: fromList(list),
    agentsSource: {
      status: agentsStatus,
      hasMore: () => false,
      retry: () => fireAndForget(saved.refetch(), SURFACE),
    } satisfies WorkSource,
  };
}

/** What a code host's source reads as before its account is known. */
function useGithubViewer() {
  const link = useGithubLinkStatusQuery();
  const viewer = createMemo((): GithubViewer | undefined => {
    if (!queryReadyGate(link) || link.data.status !== 'linked')
      return undefined;
    return { userId: link.data.userId, login: link.data.username };
  });
  const gate = (source: WorkSource): WorkSource => ({
    status: () => {
      if (viewer()) return source.status();
      if (queryReadyGate(link)) return 'off';
      return link.isError ? 'error' : 'loading';
    },
    hasMore: () => viewer() !== undefined && source.hasMore(),
    retry: () =>
      viewer() ? source.retry() : fireAndForget(link.refetch(), SURFACE),
  });
  return { viewer, gate };
}

function useGithubPullRequests(viewer: Accessor<GithubViewer | undefined>) {
  const input = createMemo(() =>
    viewer()
      ? reviewsSoupInput('recently_updated', {
          scope: 'involving',
          filters: DEFAULT_REVIEWS_FILTERS,
        })
      : undefined
  );
  const list = useHomeEntities(input, () => isGithubPrEntity, {
    showSupportedForeignEntities: true,
  });
  const open = createMemo(() =>
    list
      .entities()
      .filter(isGithubPrEntity)
      .filter((entity) => entity.metadata.status === 'open')
  );
  const { hasConflicts } = useReviewsMergeabilityQuery(
    () => open().map(({ metadata }) => metadata),
    () => open().length > 0
  );
  const pullRequests = createMemo(() => {
    const account = viewer();
    if (!account) return [];
    return open().map((entity) =>
      toWorkPullRequest(entity, account, hasConflicts(entity.metadata))
    );
  });
  return { pullRequests, source: fromList(list) };
}

function useGithubIssues(viewer: Accessor<GithubViewer | undefined>) {
  const connected = useConnectedRepositories(useReviewsFacetsQuery());
  const names = createMemo(() =>
    connected.repositories().map(({ owner, name }) => ({ owner, repo: name }))
  );
  const asked = () =>
    viewer() !== undefined && connected.isComplete() && names().length > 0;
  const query = useGithubIssuesQuery(
    () => ({
      repositories: names().slice(0, MAX_ISSUE_REPOSITORIES),
      involvement: 'assigned',
      state: 'open',
    }),
    asked
  );
  const issues = createMemo(() => {
    const account = viewer();
    return account
      ? query.issues().map((issue) => toWorkIssue(issue, account))
      : [];
  });
  const status = (): WorkSourceStatus => {
    if (connected.isError()) return 'error';
    if (!connected.isComplete()) return 'loading';
    if (names().length === 0) return 'ready';
    if (query.error() && issues().length === 0) return 'error';
    return query.isLoading() ? 'loading' : 'ready';
  };
  const source: WorkSource = {
    status,
    // Repositories past the search limit are not asked about either.
    hasMore: () => query.hasMore() || names().length > MAX_ISSUE_REPOSITORIES,
    retry: () => {
      if (connected.isError()) connected.retry();
      else fireAndForget(query.retry(), SURFACE);
    },
  };
  return { issues, source };
}

/**
 * The person's own work across connected agents, GitHub and GitLab. A source
 * that fails or is not connected never hides the others.
 */
export function useWorkOverview(): WorkOverview {
  const agentWork = useAgentWork();
  const github = useGithubViewer();
  const reviews = useGithubPullRequests(github.viewer);
  const tasks = useGithubIssues(github.viewer);
  const gitlab = useGitlabWork();
  const pullRequests = createMemo(() => [
    ...reviews.pullRequests(),
    ...gitlab.pullRequests(),
  ]);
  const issues = createMemo(() => [...tasks.issues(), ...gitlab.issues()]);
  return {
    agents: agentWork.agents,
    sessions: agentWork.sessions,
    pullRequests,
    issues,
    feed: createMemo(() =>
      orderWork([...agentWork.sessions(), ...pullRequests(), ...issues()])
    ),
    sources: {
      agents: agentWork.agentsSource,
      sessions: agentWork.sessionsSource,
      pullRequests: joinSources(
        github.gate(reviews.source),
        gitlab.pullRequestsSource
      ),
      issues: joinSources(github.gate(tasks.source), gitlab.issuesSource),
    },
  };
}
