import type { EntityData } from '@entity';
import { describe, expect, it } from 'vitest';
import { byUrgency, sessionStanding } from './session-standing';

const NOW = Date.parse('2026-05-20T12:00:00Z');
const HOUR = 60 * 60 * 1000;

type Session = Extract<EntityData, { type: 'agent_session' }>;

const session = (
  id: string,
  state: Pick<Session, 'status' | 'turnState'>,
  hoursAgo = 1
): EntityData => ({
  type: 'agent_session',
  id,
  name: id,
  ownerId: 'user',
  botId: 'bot',
  updatedAt: new Date(NOW - hoursAgo * HOUR).toISOString(),
  ...state,
});

const finished = (id: string) =>
  session(id, { status: 'ready', turnState: 'idle' });
const working = (id: string) =>
  session(id, { status: 'ready', turnState: 'running' });
const failed = (id: string, hoursAgo?: number) =>
  session(id, { status: 'ready', turnState: 'failed' }, hoursAgo);

describe('byUrgency', () => {
  const order = (...sessions: EntityData[]) =>
    byUrgency(sessions, NOW).map(({ id }) => id);

  it('puts a failure first and a running session above finished ones', () => {
    expect(
      order(finished('done'), working('running'), failed('broken'))
    ).toEqual(['broken', 'running', 'done']);
  });

  it('keeps the order it was given among sessions of one urgency', () => {
    expect(order(finished('b'), finished('a'))).toEqual(['b', 'a']);
  });

  it('lets go of a failure after a day', () => {
    expect(order(finished('done'), failed('old', 30))).toEqual(['done', 'old']);
  });
});

describe('sessionStanding', () => {
  it('has none for something that is not a session', () => {
    expect(
      sessionStanding({ type: 'chat', id: 'c', name: 'c', ownerId: 'user' })
    ).toBeUndefined();
  });
});
