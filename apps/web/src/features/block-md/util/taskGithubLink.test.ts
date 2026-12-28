import { describe, expect, it } from 'vitest';
import { teamGithubSkipsTask } from './taskGithubLink';

describe('teamGithubSkipsTask', () => {
  it.each([null, 'view', 'comment'] as const)(
    'skips a task when the team access is %s',
    (access) => expect(teamGithubSkipsTask(access)).toBe(true)
  );

  it.each(['edit', 'owner'] as const)(
    'links a task when the team access is %s',
    (access) => expect(teamGithubSkipsTask(access)).toBe(false)
  );
});
