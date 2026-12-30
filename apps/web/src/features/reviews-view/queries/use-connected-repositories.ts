import { repositoryLabel } from '@app/features/agents-view/core/repository';
import { fireAndForget } from '@core/util/fireAndForget';
import { useAgentRepositoriesQuery } from '@queries/agent-repositories/repositories';
import { createMemo } from 'solid-js';
import { mergeConnectedRepositories } from '../core/connected-repositories';
import type { useReviewsFacetsQuery } from './use-reviews-facets-query';

/**
 * Every repository connected for the viewer and their teams: those the GitHub
 * App reaches, and those pull requests are stored for. Status-gated, so a
 * pending read never suspends the view.
 */
export function useConnectedRepositories(
  facets: Pick<
    ReturnType<typeof useReviewsFacetsQuery>,
    'query' | 'repositories'
  >
) {
  const reachable = useAgentRepositoriesQuery();
  const repositories = createMemo(() =>
    mergeConnectedRepositories(
      reachable.isSuccess
        ? reachable.data.repositories.map((repository) =>
            repositoryLabel(repository.url)
          )
        : [],
      facets.repositories()
    )
  );
  return {
    repositories,
    isLoading: () => reachable.isLoading || facets.query.isLoading,
    /** Both reads answered, so a repository missing here is not connected. */
    isComplete: () => reachable.isSuccess && facets.query.isSuccess,
    isError: () => reachable.isError || facets.query.isError,
    retry: () => {
      if (reachable.isError) fireAndForget(reachable.refetch(), 'reviews-view');
      if (facets.query.isError)
        fireAndForget(facets.query.refetch(), 'reviews-view');
    },
  };
}
