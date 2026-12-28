import { latestPlan } from '@app/features/block-agent/state/session-summary';
import { throwOnErr } from '@core/util/result';
import { agentSessionStepKeys } from '@queries/agent-session/keys';
import { agentHarnessServiceClient } from '@service-agent-harness/client';
import {
  keepPreviousData,
  queryOptions,
  useQuery,
} from '@tanstack/solid-query';
import type { Accessor } from 'solid-js';

/** Where a session is in the plan its agent wrote. */
export type SessionSteps = {
  /** The step under way, or the next one. */
  current?: string;
  done: number;
  total: number;
};

/** Each reading loads the session's whole log, so it is not a live counter. A
 *  new state of the turn reads it again at once. */
const REFRESH_MS = 120_000;

function sessionStepsQueryOptions(
  sessionId: string,
  turn: string,
  running: boolean
) {
  return queryOptions({
    queryKey: agentSessionStepKeys.plan(sessionId, turn).queryKey,
    // Only the plan is kept: a session's history can be long.
    queryFn: async (): Promise<SessionSteps | null> => {
      const { messages } = await throwOnErr(() =>
        agentHarnessServiceClient.foldedLog(sessionId)
      );
      const plan = latestPlan(messages);
      if (!plan?.length) return null;
      const current =
        plan.find(({ status }) => status === 'in_progress') ??
        plan.find(({ status }) => status === 'pending');
      return {
        current: current?.content,
        done: plan.filter(({ status }) => status === 'completed').length,
        total: plan.length,
      };
    },
    placeholderData: keepPreviousData,
    staleTime: REFRESH_MS,
    refetchInterval: running ? REFRESH_MS : false,
    retry: false,
    throwOnError: false,
  });
}

/** The plan of a session that is running or waits for an answer. */
export function useSessionStepsQuery(
  sessionId: Accessor<string>,
  /** The state of its turn; another one reads the plan again. */
  turn: Accessor<string>,
  running: Accessor<boolean>
) {
  return useQuery(() =>
    sessionStepsQueryOptions(sessionId(), turn(), running())
  );
}
