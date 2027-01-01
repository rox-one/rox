import type { SoupItemFieldsFragment } from '../../../src/lib/service-clients/service-storage/graphql/generated/graphql';

/** The person's linked GitHub account. */
export const GITHUB_USER = { id: '42', login: 'viewer' };

export type StubPullRequest = {
  number: number;
  title: string;
  updatedAt: string;
  /** Asks the viewer for a review. */
  asksViewer?: boolean;
  review?: 'approved' | 'changes_requested' | 'review_required';
  checks?: 'success' | 'failure';
};

export const pullRequestUrl = (number: number) =>
  `https://github.com/acme/shop/pull/${number}`;

/** An open pull request, as the server lists it. */
export const pullRequest = (stub: StubPullRequest) =>
  ({
    __typename: 'GraphqlSoupForeignEntity',
    id: `pr-${stub.number}`,
    entityType: 'FOREIGN_ENTITY',
    displayName: stub.title,
    foreignEntityId: `acme/shop/pull/${stub.number}`,
    foreignEntitySource: 'github_pull_request',
    storedForId: 'viewer',
    storedForAuthEntity: 'user',
    createdAt: stub.updatedAt,
    updatedAt: stub.updatedAt,
    frecencyScore: null,
    isFavorited: false,
    sourceMetadata: {
      owner: 'acme',
      repo: 'shop',
      number: stub.number,
      name: stub.title,
      url: pullRequestUrl(stub.number),
      status: 'open',
      draft: false,
      hasConflicts: false,
      reviewDecision: stub.review ?? 'review_required',
      requestedReviewerGithubUserIds: stub.asksViewer ? [GITHUB_USER.id] : [],
      checks: stub.checks
        ? [{ name: 'build', status: 'completed', conclusion: stub.checks }]
        : [],
    },
  }) satisfies Partial<SoupItemFieldsFragment> & Record<string, unknown>;
