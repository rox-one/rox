import { describe, expect, it } from 'vitest';
import {
  codexConnection,
  githubConnection,
  gitlabConnection,
  machineAgentConnection,
  machinesConnection,
} from './connection-state';
import type { WorkItem, WorkSession, WorkStanding } from './work';
import {
  countSessions,
  joinStatuses,
  orderWork,
  pullRequestStanding,
} from './work-feed';

const NOW = Date.parse('2027-01-02T12:00:00Z');

const session = (
  id: string,
  standing: WorkStanding,
  updatedAt = '2027-01-02T11:00:00Z'
): WorkSession => ({
  kind: 'session',
  id,
  title: id,
  standing,
  updatedAt,
  ownerId: 'me',
  agentId: 'agent',
});

const pullRequest = (standing: WorkStanding, updatedAt: string): WorkItem => ({
  kind: 'pull_request',
  connectionId: 'github',
  id: 'pr',
  title: 'pr',
  standing,
  updatedAt,
  repository: 'acme/app',
  number: 1,
  url: 'https://github.com/acme/app/pull/1',
  draft: false,
  checks: 'passed',
  review: 'approved',
  conflicts: false,
  waitsForViewer: standing === 'waiting',
});

const ids = (items: WorkItem[]) => items.map(({ id }) => id);

describe('orderWork', () => {
  it('puts what waits first, then failed, working, to do and finished', () => {
    const standings: WorkStanding[] = [
      'finished',
      'todo',
      'working',
      'failed',
      'waiting',
    ];
    const feed = orderWork(
      standings.map((standing) => session(standing, standing)),
      NOW
    );
    expect(ids(feed)).toEqual([...standings].reverse());
  });

  it('lists the newest first within one standing and survives a bad date', () => {
    const feed = orderWork(
      [
        session('bad', 'working', 'not a date'),
        session('old', 'working', '2027-01-02T09:00:00Z'),
        session('new', 'working', '2027-01-02T10:00:00Z'),
      ],
      NOW
    );
    expect(ids(feed)).toEqual(['new', 'old', 'bad']);
  });

  it('lets go of a day-old question but not of a review still asked for', () => {
    const old = '2027-01-01T11:00:00Z';
    const feed = orderWork(
      [
        session('asked', 'waiting', old),
        session('running', 'working'),
        pullRequest('waiting', old),
      ],
      NOW
    );
    expect(ids(feed)).toEqual(['pr', 'running', 'asked']);
  });
});

describe('pullRequestStanding', () => {
  const open = {
    draft: false,
    checks: 'passed',
    review: 'unknown',
    conflicts: false,
    authored: false,
    reviewRequested: false,
  } as const;

  it.each([
    ['a requested review', { reviewRequested: true }, 'waiting'],
    ['a draft', { reviewRequested: true, draft: true }, 'working'],
    ['own approved work', { authored: true, review: 'approved' }, 'waiting'],
    ['own conflicts', { authored: true, conflicts: true }, 'waiting'],
    ["somebody's conflicts", { conflicts: true }, 'working'],
    ['failed checks', { checks: 'failed' }, 'failed'],
  ] as const)('reads %s', (_name, change, standing) => {
    expect(pullRequestStanding({ ...open, ...change })).toEqual({
      standing,
      waitsForViewer: standing === 'waiting',
    });
  });
});

it('counts the running and waiting sessions of each agent', () => {
  const agents = [
    { id: 'agent', name: 'A' },
    { id: 'idle', name: 'B' },
  ];
  const sessions = [
    session('1', 'working'),
    session('2', 'waiting'),
    session('3', 'finished'),
  ];
  expect(
    countSessions(agents, sessions).map(({ working, waiting }) => [
      working,
      waiting,
    ])
  ).toEqual([
    [1, 1],
    [0, 0],
  ]);
});

describe('connections', () => {
  const machine = {
    connected: false,
    lastConnectedAt: '2027-01-01T00:00:00Z',
    programs: ['codex'],
  };

  it('never reads a missing answer as not connected', () => {
    const states = [
      machinesConnection(undefined),
      machineAgentConnection('claude-code', undefined),
      codexConnection(undefined, []),
      githubConnection(undefined, undefined),
    ].map(({ state }) => state);
    expect(states).toEqual(['unknown', 'unknown', 'unknown', 'unknown']);
  });

  it('reads an agent only from the machines that run it', () => {
    const claude = {
      connected: true,
      lastConnectedAt: '2027-01-02T00:00:00Z',
      programs: ['claude-code', 'opencode'],
    };
    const machines = [machine, claude];
    expect(machineAgentConnection('claude-code', machines)).toEqual({
      id: 'claude-code',
      state: 'connected',
      units: 1,
      lastConnectedAt: claude.lastConnectedAt,
    });
    expect(codexConnection({ connected: false }, machines)).toMatchObject({
      state: 'offline',
      reason: 'machine_offline',
      units: 1,
    });
  });

  it('does not claim an agent no session has named', () => {
    expect(machineAgentConnection('claude-code', [machine])).toMatchObject({
      state: 'unknown',
      reason: 'agent_not_reported',
    });
  });

  it('is offline only while every machine is away', () => {
    expect(machinesConnection([machine])).toMatchObject({ state: 'offline' });
    expect(
      machinesConnection([machine, { ...machine, connected: true }])
    ).toMatchObject({ state: 'connected', units: 2 });
  });

  it('asks for a new sign-in when the GitHub grant expired', () => {
    expect(
      githubConnection({ status: 'reauthentication_required' }, undefined)
    ).toMatchObject({ state: 'attention', reason: 'sign_in_expired' });
  });
});

describe('joinStatuses', () => {
  it('ignores a host that is off and shows one that failed', () => {
    expect(joinStatuses(['off', 'off'])).toBe('off');
    expect(joinStatuses(['off', 'ready'])).toBe('ready');
    expect(joinStatuses(['loading', 'ready'])).toBe('loading');
    expect(joinStatuses(['ready', 'loading', 'error'])).toBe('error');
  });
});

describe('gitlabConnection', () => {
  it('asks for a new token once GitLab refuses the stored one', () => {
    const connection = { account: 'octo' };
    expect(gitlabConnection(connection, false)).toMatchObject({
      state: 'connected',
      account: 'octo',
    });
    expect(gitlabConnection(connection, true)).toMatchObject({
      state: 'attention',
      reason: 'token_refused',
    });
  });

  it('tells no connection from no answer', () => {
    expect(gitlabConnection(null, false).state).toBe('not_connected');
    expect(gitlabConnection(undefined, false).state).toBe('unknown');
  });
});
