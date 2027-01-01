import type {
  WorkAgent,
  WorkChecks,
  WorkItem,
  WorkReview,
  WorkSession,
  WorkSourceStatus,
  WorkStanding,
} from './work';

const DAY_MS = 24 * 60 * 60 * 1000;

const RANK: Record<WorkStanding, number> = {
  waiting: 0,
  failed: 1,
  working: 2,
  todo: 3,
  finished: 4,
};

function time(value: string | undefined): number {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * A session's question or failure older than a day no longer holds a place
 * above newer work, as in the session lists. A pull request keeps its place:
 * a review stays asked for until it is given.
 */
function rank(item: WorkItem, now: number): number {
  const stale =
    item.kind === 'session' &&
    (item.standing === 'waiting' || item.standing === 'failed') &&
    now - time(item.updatedAt) >= DAY_MS;
  return RANK[stale ? 'finished' : item.standing];
}

/** Waiting, failed, working, to do, finished; the newest first in each. */
export const orderWork = (
  items: readonly WorkItem[],
  now = Date.now()
): WorkItem[] =>
  [...items].sort(
    (a, b) =>
      rank(a, now) - rank(b, now) || time(b.updatedAt) - time(a.updatedAt)
  );

export function checksOf(summary: {
  failed: number;
  pending: number;
  passed: number;
}): WorkChecks {
  if (summary.failed > 0) return 'failed';
  if (summary.pending > 0) return 'running';
  return summary.passed > 0 ? 'passed' : 'unknown';
}

/** Where an open pull request stands for the person looking at it. */
export function pullRequestStanding(input: {
  draft: boolean;
  checks: WorkChecks;
  review: WorkReview;
  conflicts: boolean | 'unknown';
  authored: boolean;
  reviewRequested: boolean;
}): { standing: WorkStanding; waitsForViewer: boolean } {
  const authorActs =
    input.authored &&
    (input.review === 'changes_requested' ||
      input.conflicts === true ||
      (input.review === 'approved' && input.checks === 'passed'));
  if (!input.draft && (input.reviewRequested || authorActs))
    return { standing: 'waiting', waitsForViewer: true };
  return {
    standing: input.checks === 'failed' ? 'failed' : 'working',
    waitsForViewer: false,
  };
}

/**
 * One status for the same kind of work on several hosts. A host that is off
 * says nothing; one that failed shows, while the others' items stay listed.
 */
export function joinStatuses(
  statuses: readonly WorkSourceStatus[]
): WorkSourceStatus {
  const on = statuses.filter((status) => status !== 'off');
  if (on.length === 0) return 'off';
  if (on.includes('error')) return 'error';
  return on.includes('loading') ? 'loading' : 'ready';
}

/** Each agent with how many of its sessions run and how many wait. */
export const countSessions = (
  agents: readonly Omit<WorkAgent, 'working' | 'waiting'>[],
  sessions: readonly WorkSession[]
): WorkAgent[] =>
  agents.map((agent) => {
    const own = sessions.filter((session) => session.agentId === agent.id);
    return {
      ...agent,
      working: own.filter(({ standing }) => standing === 'working').length,
      waiting: own.filter(({ standing }) => standing === 'waiting').length,
    };
  });
