import type { RecentWindow } from '@service-auth/generated/schemas/recentWindow';

/** The window both sites count the same way. */
export const SHARED_WINDOW = '30d' satisfies RecentWindow;

/** What stats.rox.one shows about the person who reads this page. */
export type PublicStatsRow =
  /** It didn't answer, or not in a way this build understands. */
  | { state: 'unreachable' }
  /** It doesn't know who is asking, so their row can't be told. */
  | { state: 'signedOut' }
  /** It knows them and has no usage of theirs. */
  | { state: 'none' }
  | {
      state: 'found';
      handle: string;
      tokens: number;
      rank: number | undefined;
      updatedAt: string | undefined;
    };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * Reads the site's answer about `handle`. A row that the site doesn't mark as
 * the reader's own is never shown as theirs: usernames there can coincide.
 */
export function readPublicStatsRow(
  handle: string,
  answer: unknown
): PublicStatsRow {
  if (!isRecord(answer) || !isRecord(answer.profile)) {
    return { state: 'unreachable' };
  }
  const { profile, rank, updatedAt } = answer;
  if (profile.isSelf !== true) return { state: 'none' };
  const tokens = isRecord(profile.metrics)
    ? profile.metrics.tokensTotal
    : undefined;
  if (typeof tokens !== 'number' || !Number.isFinite(tokens)) {
    return { state: 'unreachable' };
  }
  return {
    state: 'found',
    handle,
    tokens,
    rank: typeof rank === 'number' && rank > 0 ? rank : undefined,
    updatedAt: typeof updatedAt === 'string' ? updatedAt : undefined,
  };
}
