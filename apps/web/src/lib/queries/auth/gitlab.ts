import { fireAndForget } from '@core/util/fireAndForget';
import { throwOnErr } from '@core/util/result';
import { queryClient } from '@queries/client';
import { authServiceClient } from '@service-auth/client';
import type { PutGitlabConnectionRequest } from '@service-auth/generated/schemas';
import { useMutation, useQuery } from '@tanstack/solid-query';
import { authKeys } from './keys';

/** GitLab sends Rox no events, so its lists are asked for again on a timer. */
const WORK_REFRESH_MS = 2 * 60 * 1000;

const connectionOptions = () => ({
  queryKey: authKeys.gitlabConnection.queryKey,
  queryFn: () => throwOnErr(() => authServiceClient.getGitlabConnection()),
});

/** A refused token stays refused, so a failed read is not repeated at once. */
const LIVE_LIST = {
  staleTime: WORK_REFRESH_MS,
  refetchInterval: WORK_REFRESH_MS,
  retry: false,
} as const;

const mergeRequestsOptions = (enabled: boolean) => ({
  ...LIVE_LIST,
  queryKey: authKeys.gitlabMergeRequests.queryKey,
  queryFn: () => throwOnErr(() => authServiceClient.listGitlabMergeRequests()),
  enabled,
});

const issuesOptions = (enabled: boolean) => ({
  ...LIVE_LIST,
  queryKey: authKeys.gitlabIssues.queryKey,
  queryFn: () => throwOnErr(() => authServiceClient.listGitlabIssues()),
  enabled,
});

/** The connected GitLab account, if any. Does not ask GitLab itself. */
export function useGitlabConnectionQuery() {
  return useQuery(() => connectionOptions());
}

/** Open merge requests the connected account has a part in, read live. */
export function useGitlabMergeRequestsQuery(enabled: () => boolean) {
  return useQuery(() => mergeRequestsOptions(enabled()));
}

/** Open issues assigned to the connected account, read live. */
export function useGitlabIssuesQuery(enabled: () => boolean) {
  return useQuery(() => issuesOptions(enabled()));
}

/**
 * The next account starts with empty lists. They load on their own time: the
 * connection is what the person waits for.
 */
async function refreshGitlab() {
  await queryClient.invalidateQueries({
    queryKey: authKeys.gitlabConnection.queryKey,
  });
  for (const { queryKey } of [
    authKeys.gitlabMergeRequests,
    authKeys.gitlabIssues,
  ]) {
    fireAndForget(queryClient.resetQueries({ queryKey }), 'gitlab-work');
  }
}

/** Connects an account, or replaces its token. */
export function useConnectGitlab() {
  return useMutation(() => ({
    mutationFn: (request: PutGitlabConnectionRequest) =>
      throwOnErr(() => authServiceClient.putGitlabConnection(request)),
    onSuccess: refreshGitlab,
  }));
}

/** Forgets the account. This does not revoke the token at GitLab. */
export function useDisconnectGitlab() {
  return useMutation(() => ({
    mutationFn: () =>
      throwOnErr(() => authServiceClient.deleteGitlabConnection()),
    onSuccess: refreshGitlab,
  }));
}
