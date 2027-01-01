import type {
  AgentSessionEntity,
  GithubPullRequestEntity,
} from '@entity/types/entity';
import type { GithubIssue } from '@service-auth/generated/schemas';
import { describe, expect, it } from 'vitest';
import { toWorkIssue, toWorkPullRequest, toWorkSession } from './to-work-item';

const SESSION: AgentSessionEntity = {
  type: 'agent_session',
  id: 'session',
  name: 'Fix the build',
  ownerId: 'owner',
  botId: 'bot',
  harness: 'roxd',
  status: 'session/end',
  turnState: 'blocked',
  repoUrl: 'https://github.com/acme/app.git',
  repoBranch: 'main',
  workingBranch: 'fix/build',
};

const PULL_REQUEST: GithubPullRequestEntity = {
  type: 'foreign',
  id: 'pr',
  name: 'PR',
  ownerId: 'owner',
  foreignId: 'acme/app/pull/7',
  storedForId: 'team',
  storedForAuthEntity: 'team',
  foreignSource: 'github_pull_request',
  metadata: {
    number: 7,
    name: 'Add search',
    owner: 'acme',
    repo: 'app',
    url: 'https://github.com/acme/app/pull/7',
    status: 'open',
    additions: 1,
    deletions: 1,
    comments: [],
    checks: [],
    labels: [],
    hasConflicts: true,
    requestedReviewerGithubUserIds: ['42'],
  },
};

const ISSUE: GithubIssue = {
  assigneeLogins: ['Octo'],
  comments: 0,
  createdAt: '2027-01-01T00:00:00Z',
  labels: [],
  number: 3,
  owner: 'acme',
  repo: 'app',
  state: 'open',
  title: 'Slow search',
  updatedAt: '2027-01-01T00:00:00Z',
  url: 'https://github.com/acme/app/issues/3',
};

describe('to work items', () => {
  it('reads a session on a paired machine without naming its agent', () => {
    expect(toWorkSession(SESSION)).toMatchObject({
      standing: 'waiting',
      connectionId: 'other-agents',
      repository: 'acme/app',
      branch: 'fix/build',
      pullRequest: undefined,
    });
  });

  it('reads a review asked of the viewer, and unknown checks as unknown', () => {
    expect(toWorkPullRequest(PULL_REQUEST, { userId: '42' })).toMatchObject({
      standing: 'waiting',
      waitsForViewer: true,
      checks: 'unknown',
      review: 'unknown',
      conflicts: true,
    });
  });

  it('lets the live conflict answer replace the stored one', () => {
    const viewer = { userId: '1' };
    expect(toWorkPullRequest(PULL_REQUEST, viewer, false)).toMatchObject({
      conflicts: false,
      waitsForViewer: false,
    });
  });

  it('matches the assignee by login whatever its case', () => {
    expect(toWorkIssue(ISSUE, { login: 'octo' }).assignedToViewer).toBe(true);
    expect(toWorkIssue(ISSUE, {}).assignedToViewer).toBe(false);
  });
});
