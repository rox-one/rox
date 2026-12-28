import { conversationState } from '@app/features/agents-view/core/conversation-state';
import type { EntityData } from '@entity';
import { match } from 'ts-pattern';

/** What a session asks of the person who looks at the list. */
export type SessionStanding = 'waiting' | 'failed' | 'working' | 'finished';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Undefined for an AI chat, which has no run to follow. */
export function sessionStanding(
  entity: EntityData
): SessionStanding | undefined {
  if (entity.type !== 'agent_session') return undefined;
  if (entity.turnState === 'failed') return 'failed';
  return match(conversationState(entity.status, entity.turnState))
    .with('waiting', () => 'waiting' as const)
    .with('starting', 'working', () => 'working' as const)
    .with('dormant', () => 'finished' as const)
    .exhaustive();
}

/**
 * What needs the person comes first, then what is running. A question or a
 * failure older than a day no longer holds a place above newer sessions.
 */
function urgency(entity: EntityData, now: number): number {
  const changedAt = entity.updatedAt ? new Date(entity.updatedAt).getTime() : 0;
  return match(sessionStanding(entity))
    .with('waiting', 'failed', () => (now - changedAt < DAY_MS ? 0 : 2))
    .with('working', () => 1)
    .with('finished', undefined, () => 2)
    .exhaustive();
}

/** The sort is stable, so sessions of one urgency keep the server's order. */
export const byUrgency = (
  entities: readonly EntityData[],
  now = Date.now()
): EntityData[] =>
  [...entities].sort((a, b) => urgency(a, now) - urgency(b, now));
