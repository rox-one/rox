import { throwOnErr } from '@core/util/result';
import { scheduledActionClient } from '@service-scheduled-action/client';
import type { MonthlyRuns } from '@service-scheduled-action/generated/schemas';
import { queryOptions, useQuery } from '@tanstack/solid-query';
import type { Accessor } from 'solid-js';
import { scheduledActionKeys } from './keys';

function monthlyRunsQueryOptions() {
  return queryOptions({
    queryKey: scheduledActionKeys.monthlyRuns.queryKey,
    queryFn: () => throwOnErr(() => scheduledActionClient.getMonthlyRuns()),
    refetchOnMount: 'always',
  });
}

/**
 * The caller's routine runs this month. Undefined until they load, and from a
 * server that doesn't count them.
 */
export function useMonthlyRuns(): Accessor<MonthlyRuns | undefined> {
  const query = useQuery(() => monthlyRunsQueryOptions());
  return () => (query.isSuccess ? query.data : undefined);
}
