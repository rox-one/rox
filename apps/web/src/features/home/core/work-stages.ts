import type {
  WorkConnection,
  WorkItem,
  WorkPullRequest,
} from '@app/features/work-connections/core/work';
import { match } from 'ts-pattern';

/** Where a piece of work stands on its way to done. */
export type WorkStage = 'waiting' | 'working' | 'checking' | 'done';

export const WORK_STAGES: readonly WorkStage[] = [
  'waiting',
  'working',
  'checking',
  'done',
];

const DAY_MS = 24 * 60 * 60 * 1000;

const changedAt = (item: WorkItem): number =>
  item.updatedAt ? Date.parse(item.updatedAt) || 0 : 0;

const sameDay = (time: number, now: Date) =>
  new Date(time).toDateString() === now.toDateString();

function stageOf(item: WorkItem, now: Date): WorkStage | undefined {
  // An issue nobody has begun is a task, not work under way.
  if (item.kind === 'issue') return undefined;
  if (item.kind === 'pull_request') {
    if (item.waitsForViewer) return 'waiting';
    return item.draft ? 'working' : 'checking';
  }
  return match(item.standing)
    .with('waiting', () => 'waiting' as const)
    .with('failed', () =>
      // An old failure nobody acted on is history.
      now.getTime() - changedAt(item) < DAY_MS
        ? ('waiting' as const)
        : undefined
    )
    .with('working', () => 'working' as const)
    .with('todo', 'finished', () =>
      sameDay(changedAt(item), now) ? ('done' as const) : undefined
    )
    .exhaustive();
}

/**
 * The feed split into stages, each in the feed's order. Work an agent handed
 * over as a pull request that is still open is listed once, as that request.
 */
export function stageWork(
  feed: readonly WorkItem[],
  now: Date
): Record<WorkStage, WorkItem[]> {
  const open = new Set(
    feed.flatMap((item) => (item.kind === 'pull_request' ? [item.url] : []))
  );
  const stages: Record<WorkStage, WorkItem[]> = {
    waiting: [],
    working: [],
    checking: [],
    done: [],
  };
  for (const item of feed) {
    const stage = stageOf(item, now);
    if (!stage) continue;
    const handedOver =
      stage === 'done' &&
      item.kind === 'session' &&
      item.pullRequest !== undefined &&
      open.has(item.pullRequest.url);
    if (!handedOver) stages[stage].push(item);
  }
  return stages;
}

/** The one thing to know about a pull request at a glance. */
export type PullRequestNote =
  | 'conflicts'
  | 'changes_requested'
  | 'approved'
  | 'your_review'
  | 'checks_failed'
  | 'checks_running'
  | 'draft'
  | 'review_awaited';

export function pullRequestNote(pr: WorkPullRequest): PullRequestNote {
  if (pr.conflicts === true) return 'conflicts';
  if (pr.checks === 'failed') return 'checks_failed';
  if (pr.review === 'changes_requested') return 'changes_requested';
  if (pr.draft) return 'draft';
  if (pr.checks === 'running') return 'checks_running';
  if (pr.review === 'approved') return 'approved';
  return pr.waitsForViewer ? 'your_review' : 'review_awaited';
}

/**
 * The connections worth a place on Home: those that work or need the person,
 * then those the person can make now. One whose state is not known is left
 * out, so Home never offers to connect what may be connected already.
 */
export function shownConnections(connections: readonly WorkConnection[]): {
  made: WorkConnection[];
  offered: WorkConnection[];
} {
  return {
    made: connections.filter(
      ({ state }) => state !== 'unknown' && state !== 'not_connected'
    ),
    offered: connections.filter(
      ({ id, state, reason }) =>
        state === 'not_connected' &&
        reason !== 'not_available' &&
        // Claude Code and Codex lead to the same screen and say more.
        id !== 'other-agents'
    ),
  };
}
