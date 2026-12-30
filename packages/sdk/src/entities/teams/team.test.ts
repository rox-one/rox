import { describe, expect, test } from 'bun:test';
import type { RoxClient } from '../../utils/client';
import { RoxError } from '../../utils/unwrap';
import { User } from '../users/user';
import { Team } from './team';

const TEAM_ID = '0190b6a5-6a40-7c4e-8b1e-2f6d1f0a9c21';

function setup() {
  let lists = 0;
  const client = {
    auth: {
      getTeam: async () => ({ data: { team: { id: TEAM_ID }, members: [] } }),
      listTeamAgents: async () => {
        lists += 1;
        return {
          data: {
            agents: [
              {
                userId: 'macro|ada@example.com',
                teamId: TEAM_ID,
                name: 'Ada',
                jobDescription: 'Answers support questions',
                personality: 'Brief',
                status: 'running',
                createdBy: 'macro|owner@example.com',
                createdAt: '2026-12-01T00:00:00Z',
              },
              {
                userId: 'macro|bob@example.com',
                teamId: TEAM_ID,
                name: 'Bob',
                jobDescription: '',
                personality: '',
                status: 'paused',
                createdBy: null,
                createdAt: '2026-12-02T00:00:00Z',
              },
            ],
          },
        };
      },
    },
  } as unknown as RoxClient;
  return { client, lists: () => lists };
}

describe('Team.agents', () => {
  test('lists the current team’s agents as user handles', async () => {
    const { client } = setup();
    const agents = await Team.byId(client, TEAM_ID).agents();
    expect(agents.map(({ name, status }) => [name, status])).toEqual([
      ['Ada', 'running'],
      ['Bob', 'paused'],
    ]);
    expect(agents[0]?.user).toBeInstanceOf(User);
    expect(agents[0]?.user.id).toBe('macro|ada@example.com');
    expect(agents[0]?.invitedBy?.id).toBe('macro|owner@example.com');
    expect(agents[1]?.invitedBy).toBeUndefined();
  });

  test('refuses another team instead of answering with the current one', async () => {
    const { client, lists } = setup();
    const call = Team.byId(client, 'another-team').agents();
    await expect(call).rejects.toThrow(RoxError);
    expect(lists()).toBe(0);
  });
});
