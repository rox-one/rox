import { useUserId } from '@core/context/user';
import { authKeys } from '@queries/auth/keys';
import { queryOptions, useQuery } from '@tanstack/solid-query';
import { readPublicStatsAccount } from '../../usage/core/public-stats';
import {
  type PublicStatsRow,
  readPublicStatsRow,
  SHARED_WINDOW,
} from '../core/public-stats-row';

const STATS_ORIGIN = 'https://stats.rox.one';
const STALE_MS = 5 * 60_000;

// Another site, not a Rox service: `safeFetch` would add trace headers that
// its CORS rules don't allow, and the whole read would be refused.
const read = (path: string, signal: AbortSignal) =>
  fetch(`${STATS_ORIGIN}/api/v1${path}`, { credentials: 'include', signal });

/** The site tells who is asking; a row is never guessed from a username. */
async function fetchPublicStatsRow(
  signal: AbortSignal
): Promise<PublicStatsRow> {
  const account = await readPublicStatsAccount(await read('/auth/me', signal));
  if (account.state !== 'signedIn') return account;
  if (!account.handle) return { state: 'none' };
  const handle = encodeURIComponent(account.handle);
  const response = await read(
    `/stats/profiles/${handle}?window=${SHARED_WINDOW}`,
    signal
  );
  if (response.status === 404) return { state: 'none' };
  if (!response.ok) return { state: 'unreachable' };
  return readPublicStatsRow(account.handle, await response.json());
}

const publicStatsRowQueryOptions = (userId: string | undefined) =>
  queryOptions({
    queryKey: authKeys.publicStatsRow(userId ?? '').queryKey,
    queryFn: ({ signal }) => fetchPublicStatsRow(signal),
    enabled: userId !== undefined,
    staleTime: STALE_MS,
    retry: false,
    throwOnError: false,
  });

/** The signed-in person's own row on stats.rox.one. Only ever read. */
export function usePublicStatsRowQuery() {
  const userId = useUserId();
  return useQuery(() => publicStatsRowQueryOptions(userId()));
}
