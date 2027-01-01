import { repositoryLabel } from '@app/features/agents-view/core/repository';
import { sessionStanding } from '@app/features/home/core/session-standing';
import { isAuthoredBy } from '@app/features/reviews-view/reviews-filter';
import { summarizeChecks } from '@block-pr/data/checks';
import type { DateValue } from '@core/util/date';
import type {
  AgentSessionEntity,
  GithubPullRequestEntity,
} from '@entity/types/entity';
import { isPairedRuntime } from '@queries/agents/paired-runtime';
import type {
  GithubIssue,
  GitlabIssue,
  GitlabMergeRequest,
} from '@service-auth/generated/schemas';
import { match } from 'ts-pattern';
import type {
  WorkConnectionId,
  WorkIssue,
  WorkPullRequest,
  WorkSession,
} from '../core/work';
import { checksOf, pullRequestStanding } from '../core/work-feed';

/** The viewer's linked GitHub account. */
export type GithubViewer = { userId?: string; login?: string };

function isoTime(value: DateValue | null | undefined): string | undefined {
  if (value === null || value === undefined) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/**
 * The connection an agent runs on. `program` is what its sessions on a paired
 * machine named; without it the agent is never guessed to be Claude Code.
 */
export function connectionOfHarness(
  harness: string | null | undefined,
  program?: string
): WorkConnectionId | undefined {
  if (!harness) return undefined;
  if (isPairedRuntime(harness)) {
    return match(program)
      .with('claude-code', 'codex', 'cursor', (known) => known)
      .otherwise(() => 'other-agents');
  }
  if (harness === 'cursor') return 'cursor';
  return harness.startsWith('codex') ? 'codex' : undefined;
}

export function toWorkSession(
  entity: AgentSessionEntity,
  /** What the session's agent runs on its machine, when it is known. */
  program?: string
): WorkSession {
  return {
    kind: 'session',
    id: entity.id,
    title: entity.name,
    standing: sessionStanding(entity) ?? 'finished',
    updatedAt: isoTime(entity.updatedAt),
    ownerId: entity.ownerId,
    agentId: entity.botId,
    agentName: entity.bot?.name,
    connectionId: connectionOfHarness(entity.harness, program),
    repository: entity.repoUrl ? repositoryLabel(entity.repoUrl) : undefined,
    branch: entity.workingBranch ?? entity.repoBranch ?? undefined,
    startedAt: isoTime(entity.createdAt),
    pullRequest: entity.pullRequestUrl
      ? {
          url: entity.pullRequestUrl,
          state: entity.pullRequestState ?? undefined,
        }
      : undefined,
  };
}

export function toWorkPullRequest(
  entity: GithubPullRequestEntity,
  viewer: GithubViewer,
  /** A live answer, which outranks the one stored with the pull request. */
  liveConflicts?: boolean
): WorkPullRequest {
  const { metadata } = entity;
  const facts = {
    draft: metadata.draft === true,
    checks: checksOf(summarizeChecks(metadata.checks ?? [])),
    review: metadata.reviewDecision ?? 'unknown',
    conflicts: liveConflicts ?? metadata.hasConflicts ?? 'unknown',
  } as const;
  return {
    kind: 'pull_request',
    connectionId: 'github',
    id: entity.id,
    title: metadata.name,
    repository: `${metadata.owner}/${metadata.repo}`,
    number: metadata.number,
    url: metadata.url,
    updatedAt: isoTime(metadata.githubUpdatedAt ?? entity.updatedAt),
    ...facts,
    ...pullRequestStanding({
      ...facts,
      authored: isAuthoredBy(entity, viewer.login, viewer.userId),
      reviewRequested:
        viewer.userId !== undefined &&
        (metadata.requestedReviewerGithubUserIds ?? []).includes(viewer.userId),
    }),
  };
}

export function toWorkIssue(
  issue: GithubIssue,
  viewer: GithubViewer
): WorkIssue {
  const login = viewer.login?.toLowerCase();
  return {
    kind: 'issue',
    connectionId: 'github',
    id: issue.url,
    title: issue.title,
    standing: issue.state === 'closed' ? 'finished' : 'todo',
    repository: `${issue.owner}/${issue.repo}`,
    number: issue.number,
    url: issue.url,
    updatedAt: isoTime(issue.updatedAt),
    assignedToViewer:
      login !== undefined &&
      issue.assigneeLogins.some((assignee) => assignee.toLowerCase() === login),
  };
}

/** GitLab answers only for the connected account, so its part is settled. */
export function toGitlabPullRequest(
  request: GitlabMergeRequest
): WorkPullRequest {
  const facts = {
    draft: request.draft,
    checks: request.pipeline ?? 'unknown',
    review: request.review ?? 'unknown',
    conflicts: request.conflicts,
  } as const;
  return {
    kind: 'pull_request',
    connectionId: 'gitlab',
    id: request.id,
    title: request.title,
    repository: request.project,
    number: request.number,
    url: request.url,
    updatedAt: isoTime(request.updatedAt),
    ...facts,
    ...pullRequestStanding({
      ...facts,
      authored: request.owned,
      reviewRequested: request.reviewRequested,
    }),
  };
}

export function toGitlabIssue(issue: GitlabIssue): WorkIssue {
  return {
    kind: 'issue',
    connectionId: 'gitlab',
    id: issue.id,
    title: issue.title,
    standing: 'todo',
    repository: issue.project,
    number: issue.number,
    url: issue.url,
    updatedAt: isoTime(issue.updatedAt),
    assignedToViewer: true,
    dueAt: issue.dueOn ?? undefined,
  };
}
