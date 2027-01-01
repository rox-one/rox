import type {
  WorkPullRequest,
  WorkSession,
} from '@app/features/work-connections/core/work';
import { describe, expect, it } from 'vitest';
import { pullRequestNote, shownConnections, stageWork } from './work-stages';

const NOW = new Date(2027, 0, 2, 12);
const at = (day: number, hour: number) =>
  new Date(2027, 0, day, hour).toISOString();

const session = (
  id: string,
  standing: WorkSession['standing'],
  more: Partial<WorkSession> = {}
): WorkSession => ({
  kind: 'session',
  id,
  title: id,
  standing,
  updatedAt: at(2, 9),
  ownerId: 'me',
  agentId: 'agent',
  ...more,
});

const pullRequest = (
  id: string,
  more: Partial<WorkPullRequest> = {}
): WorkPullRequest => ({
  kind: 'pull_request',
  connectionId: 'github',
  id,
  title: id,
  standing: 'working',
  updatedAt: at(1, 9),
  repository: 'acme/app',
  number: 1,
  url: `https://github.com/acme/app/pull/${id}`,
  draft: false,
  checks: 'passed',
  review: 'review_required',
  conflicts: false,
  waitsForViewer: false,
  ...more,
});

const ids = (feed: Parameters<typeof stageWork>[0]) => {
  const stages = stageWork(feed, NOW);
  return Object.fromEntries(
    Object.entries(stages).map(([stage, items]) => [
      stage,
      items.map(({ id }) => id),
    ])
  );
};

describe('stageWork', () => {
  it('puts every piece of work at its stage', () => {
    expect(
      ids([
        session('asks', 'waiting'),
        pullRequest('mine', { waitsForViewer: true }),
        session('fell', 'failed'),
        session('runs', 'working'),
        pullRequest('draft', { draft: true }),
        pullRequest('open'),
        session('ended', 'finished'),
      ])
    ).toEqual({
      waiting: ['asks', 'mine', 'fell'],
      working: ['runs', 'draft'],
      checking: ['open'],
      done: ['ended'],
    });
  });

  it('keeps an old question and drops an old failure and yesterday', () => {
    expect(
      ids([
        session('asks', 'waiting', { updatedAt: at(1, 9) }),
        session('fell', 'failed', { updatedAt: at(1, 9) }),
        session('ended', 'finished', { updatedAt: at(1, 23) }),
      ])
    ).toEqual({ waiting: ['asks'], working: [], checking: [], done: [] });
  });

  it('lists work handed over as an open pull request once', () => {
    const open = pullRequest('7');
    expect(
      ids([
        open,
        session('handed', 'finished', { pullRequest: { url: open.url } }),
        session('merged', 'finished', {
          pullRequest: { url: 'https://github.com/acme/app/pull/6' },
        }),
      ])
    ).toMatchObject({ checking: ['7'], done: ['merged'] });
  });
});

describe('pullRequestNote', () => {
  it('names what blocks it before what is fine', () => {
    const ready = { review: 'approved', checks: 'passed' } as const;
    expect(pullRequestNote(pullRequest('1', ready))).toBe('approved');
    expect(
      pullRequestNote(pullRequest('1', { ...ready, conflicts: true }))
    ).toBe('conflicts');
    expect(
      pullRequestNote(pullRequest('1', { ...ready, checks: 'failed' }))
    ).toBe('checks_failed');
    expect(pullRequestNote(pullRequest('1', { waitsForViewer: true }))).toBe(
      'your_review'
    );
  });
});

describe('shownConnections', () => {
  it('offers only what is surely absent and can be connected', () => {
    const shown = shownConnections([
      { id: 'claude-code', state: 'unknown', reason: 'agent_not_reported' },
      { id: 'codex', state: 'not_connected' },
      { id: 'cursor', state: 'unknown', reason: 'no_answer' },
      { id: 'other-agents', state: 'offline', reason: 'machine_offline' },
      { id: 'github', state: 'attention', reason: 'sign_in_expired' },
      { id: 'gitlab', state: 'not_connected', reason: 'not_available' },
    ]);
    expect(shown.made.map(({ id }) => id)).toEqual(['other-agents', 'github']);
    expect(shown.offered.map(({ id }) => id)).toEqual(['codex']);
  });
});
