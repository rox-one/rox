import { describe, expect, it } from 'vitest';
import { teamGithubSkipsTask } from './taskGithubLink';

const TEAM = 'team-1';

describe('teamGithubSkipsTask', () => {
  it.each([null, 'view', 'comment'] as const)(
    'skips a task when the team access is %s',
    (accessLevel) =>
      expect(
        teamGithubSkipsTask({ accessLevel, numberedInTeam: null }, TEAM)
      ).toBe(true)
  );

  it.each(['edit', 'owner'] as const)(
    'links a task when the team access is %s',
    (accessLevel) =>
      expect(
        teamGithubSkipsTask({ accessLevel, numberedInTeam: null }, TEAM)
      ).toBe(false)
  );

  it('links a private task numbered in the team', () => {
    expect(
      teamGithubSkipsTask({ accessLevel: null, numberedInTeam: TEAM }, TEAM)
    ).toBe(false);
  });

  it('skips a task numbered in another team', () => {
    expect(
      teamGithubSkipsTask({ accessLevel: null, numberedInTeam: 'team-2' }, TEAM)
    ).toBe(true);
  });
});
