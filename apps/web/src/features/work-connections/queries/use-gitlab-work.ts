import { fireAndForget } from '@core/util/fireAndForget';
import { thrownResultErrorHasCode } from '@core/util/result';
import {
  useGitlabConnectionQuery,
  useGitlabIssuesQuery,
  useGitlabMergeRequestsQuery,
} from '@queries/auth/gitlab';
import { queryReadyGate } from '@queries/gate';
import { type Accessor, createMemo } from 'solid-js';
import type { WorkSource, WorkSourceStatus } from '../core/work';
import { toGitlabIssue, toGitlabPullRequest } from './to-work-item';

const SURFACE = 'gitlab-work';

type WorkQuery = {
  isError: boolean;
  isSuccess: boolean;
  refetch: () => Promise<unknown>;
};

/** Whether GitLab stopped taking the stored token. */
const isRefusal = (error: unknown) =>
  thrownResultErrorHasCode(error, 'token_refused') ||
  thrownResultErrorHasCode(error, 'missing_scope');

/** The connected GitLab account, and whether its token still works. */
export function useGitlabAccount() {
  const query = useGitlabConnectionQuery();
  const connection = () =>
    queryReadyGate(query) ? (query.data.connection ?? null) : undefined;
  const connected = () => Boolean(connection());
  const requests = useGitlabMergeRequestsQuery(connected);
  return {
    connection,
    failed: () => query.isError,
    refused: () => connected() && isRefusal(requests.error),
    retry: () => fireAndForget(query.refetch(), SURFACE),
  };
}

/** Open merge requests and issues of the connected GitLab account. */
export function useGitlabWork() {
  const account = useGitlabAccount();
  const connected = () => Boolean(account.connection());
  const requests = useGitlabMergeRequestsQuery(connected);
  const assigned = useGitlabIssuesQuery(connected);

  const source = (
    query: WorkQuery,
    hasMore: Accessor<boolean>
  ): WorkSource => ({
    status: (): WorkSourceStatus => {
      if (account.connection() === null) return 'off';
      if (!connected()) return account.failed() ? 'error' : 'loading';
      if (query.isError) return 'error';
      return query.isSuccess ? 'ready' : 'loading';
    },
    hasMore: () => connected() && hasMore(),
    retry: () =>
      connected() ? fireAndForget(query.refetch(), SURFACE) : account.retry(),
  });

  return {
    pullRequests: createMemo(() =>
      connected() && queryReadyGate(requests)
        ? requests.data.mergeRequests.map(toGitlabPullRequest)
        : []
    ),
    issues: createMemo(() =>
      connected() && queryReadyGate(assigned)
        ? assigned.data.issues.map(toGitlabIssue)
        : []
    ),
    pullRequestsSource: source(
      requests,
      () => queryReadyGate(requests) && requests.data.hasMore
    ),
    issuesSource: source(
      assigned,
      () => queryReadyGate(assigned) && assigned.data.hasMore
    ),
  };
}
