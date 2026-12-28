import { throwOnErr } from '@core/util/result';
import { authKeys } from '@queries/auth/keys';
import { authServiceClient } from '@service-auth/client';
import type {
  SearchGithubIssuesRequest,
  SearchGithubIssuesResponse,
} from '@service-auth/generated/schemas';
import { infiniteQueryOptions, useInfiniteQuery } from '@tanstack/solid-query';
import type { Accessor } from 'solid-js';

/** The search route reads at most this many repositories at once. */
export const MAX_ISSUE_REPOSITORIES = 100;
const ISSUES_STALE_TIME = 60_000;

type IssueSearch = Omit<SearchGithubIssuesRequest, 'page'>;

const nextIssuesPage = (page: SearchGithubIssuesResponse) =>
  page.nextPage ?? undefined;

function githubIssuesQueryOptions(search: IssueSearch, enabled: boolean) {
  return infiniteQueryOptions({
    queryKey: authKeys.githubIssues(search).queryKey,
    queryFn: ({ pageParam }) =>
      throwOnErr(() =>
        authServiceClient.searchGithubIssues({ ...search, page: pageParam })
      ),
    initialPageParam: 1,
    getNextPageParam: nextIssuesPage,
    enabled,
    staleTime: ISSUES_STALE_TIME,
    // GitHub allows few searches a minute; the viewer retries by hand.
    retry: false,
  });
}

/**
 * GitHub issues across the named repositories, newest change first, read live
 * with the viewer's own GitHub account.
 */
export function useGithubIssuesQuery(
  request: Accessor<IssueSearch>,
  enabled: Accessor<boolean>
) {
  const query = useInfiniteQuery(() =>
    githubIssuesQueryOptions(request(), enabled())
  );
  // An issue that moves between pages while more load comes back twice.
  const issues = () => {
    if (!query.data) return [];
    const byUrl = new Map(
      query.data.pages
        .flatMap((page) => page.issues)
        .map((issue) => [issue.url, issue])
    );
    return [...byUrl.values()];
  };
  return {
    issues,
    totalCount: () => query.data?.pages.at(-1)?.totalCount ?? 0,
    isLoading: () => query.isLoading,
    error: () => query.error ?? undefined,
    hasMore: () => query.hasNextPage,
    isLoadingMore: () => query.isFetchingNextPage,
    loadMore: () => query.fetchNextPage(),
    retry: () => query.refetch(),
  };
}
