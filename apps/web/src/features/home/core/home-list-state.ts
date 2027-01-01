import type { HomeListStatus } from '../bento/types';

type ListQuery = {
  readonly fetchError?: Error | null;
  readonly error: Error | null;
  readonly isPending: boolean;
  /** A page answered, even an empty one. */
  readonly hasPageData: boolean;
  readonly data: { entities: readonly unknown[] } | undefined;
};

/**
 * Whether a list answered, is still on its way or failed. `error` leaves out a
 * network failure while cached rows are on screen, so the failure is
 * `fetchError`, and the rows that remain are `stale`.
 */
export function homeListStatus(query: ListQuery): {
  status: HomeListStatus;
  stale: boolean;
} {
  const failed = Boolean(query.fetchError ?? query.error);
  // The list isn't readable while its first request is pending.
  const answered =
    !query.isPending &&
    (query.hasPageData || Boolean(query.data?.entities.length));
  if (answered) return { status: 'ready', stale: failed };
  return { status: failed ? 'error' : 'loading', stale: false };
}

/**
 * The state of a list made of several. Rows that arrived are shown even when
 * another part failed; without any, a failure is never told as "nothing".
 */
export function combineLists(
  parts: readonly { status: HomeListStatus; stale: boolean }[],
  hasRows: boolean
): { status: HomeListStatus; stale: boolean } {
  const some = (status: HomeListStatus) =>
    parts.some((part) => part.status === status);
  if (hasRows)
    return {
      status: 'ready',
      stale: some('error') || parts.some(({ stale }) => stale),
    };
  if (some('error')) return { status: 'error', stale: false };
  return { status: some('loading') ? 'loading' : 'ready', stale: false };
}
