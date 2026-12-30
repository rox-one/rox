import { useUserId } from '@core/context/user';
import { throwOnErr } from '@core/util/result';
import { authServiceClient } from '@service-auth/client';
import type { RecentWindow } from '@service-auth/generated/schemas/recentWindow';
import { queryOptions, useQuery } from '@tanstack/solid-query';
import type { Accessor } from 'solid-js';
import { authKeys } from './keys';

const STALE_MS = 5 * 60_000;

const ownConsumptionQueryOptions = (
  userId: string | undefined,
  window: RecentWindow
) =>
  queryOptions({
    queryKey: authKeys.ownConsumption(userId ?? '', window).queryKey,
    queryFn: ({ signal }) =>
      throwOnErr(() => authServiceClient.getOwnConsumption(window, { signal })),
    enabled: userId !== undefined,
    staleTime: STALE_MS,
    retry: false,
    throwOnError: false,
  });

/** What the signed-in person consumed lately, on every team and on none. */
export function useOwnConsumptionQuery(window: Accessor<RecentWindow>) {
  const userId = useUserId();
  return useQuery(() => ownConsumptionQueryOptions(userId(), window()));
}
