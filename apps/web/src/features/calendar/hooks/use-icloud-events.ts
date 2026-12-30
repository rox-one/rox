import { useUserId } from '@core/context/user';
import { throwOnErr } from '@core/util/result';
import {
  type ICloudConnection,
  type ICloudRange,
  icloudCalendarClient,
} from '@service-email/icloud-calendar';
import { queryOptions, useQuery } from '@tanstack/solid-query';
import { type Accessor, createMemo } from 'solid-js';
import {
  type ICloudOverlayResult,
  mergeICloudOverlays,
} from '../utils/icloud-overlays';

export const icloudKey = (userId: string | undefined) =>
  ['icloud-calendar', userId] as const;

function availabilityOptions(userId: string | undefined) {
  return queryOptions({
    queryKey: [...icloudKey(userId), 'availability'],
    enabled: userId !== undefined,
    queryFn: ({ signal }) =>
      throwOnErr(() => icloudCalendarClient.availability(signal)),
    retry: false,
    staleTime: 60_000,
  });
}

function connectionsOptions(userId: string | undefined, available: boolean) {
  return queryOptions({
    queryKey: [...icloudKey(userId), 'connections'],
    enabled: userId !== undefined && available,
    queryFn: ({ signal }) =>
      throwOnErr(() => icloudCalendarClient.connections(signal)),
    refetchInterval: 30_000,
    staleTime: 10_000,
  });
}

export function useICloudConnectionQueries() {
  const userId = useUserId();
  const availability = useQuery(() => availabilityOptions(userId()));
  const connections = useQuery(() =>
    connectionsOptions(userId(), availability.data?.enabled === true)
  );
  return { userId, availability, connections };
}

function eventsOptions(input: {
  userId: string | undefined;
  accounts: Pick<ICloudConnection, 'id' | 'generation'>[];
  window: ICloudRange | undefined;
  available: boolean;
  active: boolean;
  preload: boolean;
}) {
  const { userId, accounts, window, available, active, preload } = input;
  return queryOptions({
    queryKey: [
      ...icloudKey(userId),
      'events',
      accounts.map((c) => [c.id, c.generation]),
      window,
    ],
    enabled:
      userId !== undefined &&
      available &&
      accounts.length > 0 &&
      window !== undefined &&
      (active || preload),
    queryFn: async ({ signal }): Promise<ICloudOverlayResult> => {
      if (!window) throw new Error('Missing iCloud view range');
      const result = await Promise.allSettled(
        accounts.map((c) =>
          throwOnErr(() =>
            icloudCalendarClient.events(c.id, c.generation, window, signal)
          )
        )
      );
      if (signal.aborted) throw new Error('iCloud read cancelled');
      return mergeICloudOverlays(result);
    },
    refetchInterval: active ? 30_000 : false,
    staleTime: 10_000,
    refetchOnWindowFocus: active,
    retry: false,
  });
}

export function useICloudEvents(
  range: Accessor<ICloudRange | undefined>,
  active: Accessor<boolean>,
  preload = false
) {
  const { userId, availability, connections } = useICloudConnectionQueries();
  const current = createMemo(() =>
    (connections.data?.connections ?? [])
      .filter((c) => c.status === 'active')
      .map(({ id, generation }) => ({ id, generation }))
  );
  const query = useQuery(() => {
    const window = range();
    return eventsOptions({
      userId: userId(),
      accounts: current(),
      window: window && { ...window },
      available: availability.data?.enabled === true && connections.isSuccess,
      active: active(),
      preload,
    });
  });
  const result = createMemo(() =>
    availability.data?.enabled && !query.isPlaceholderData
      ? query.data
      : undefined
  );
  return {
    result,
    writesEnabled: () =>
      availability.data?.enabled === true &&
      availability.data?.writesEnabled === true,
    error: () =>
      availability.data?.enabled === true &&
      (connections.isError ||
        query.isError ||
        (result()?.failedConnections ?? 0) > 0),
    loading: () =>
      availability.data?.enabled === true &&
      (connections.isPending || (current().length > 0 && query.isPending)),
    unreadable: () => result()?.unreadableResources ?? 0,
    reauth: () =>
      availability.data?.enabled === true &&
      (connections.data?.connections ?? []).some(
        (c) => c.status === 'reauth_required'
      ),
    syncPending: () => result()?.syncPending ?? false,
    partialCoverage: () => result()?.partialCoverage ?? false,
  };
}
