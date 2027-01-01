import { createQueryKeys } from '@lukemorales/query-key-factory';
import type { SearchGithubIssuesRequest } from '@service-auth/generated/schemas';

export const authKeys = createQueryKeys('auth', {
  aiBillingPlans: null,
  aiBillingSummary: null,
  subscriptionStatus: null,
  trialEligibility: null,
  codexStatus: null,
  codexEnvironments: null,
  codexLogin: (attemptId: string) => ({ queryKey: [attemptId] }),
  cursorApiKeyStatus: null,
  cursorModels: null,
  githubLinkStatus: null,
  githubIssues: (search: Omit<SearchGithubIssuesRequest, 'page'>) => ({
    queryKey: [search],
  }),
  gitlabConnection: null,
  gitlabIssues: null,
  gitlabMergeRequests: null,
  emailConnectionProviders: (viewerId?: string, session?: number) => [
    viewerId,
    session,
  ],
  macroAccount: (userId: string) => [userId],
  ownConsumption: (userId: string, window: string) => [userId, window],
  publicStatsRow: (userId: string) => [userId],
  userInfo: null,
  userLanguage: null,
  userName: (
    viewerId: string,
    session: number,
    generation: number,
    userId: string
  ) => ({
    queryKey: [viewerId, session, generation, userId],
  }),
  userNameSelf: (viewerId: string, session: number) => [viewerId, session],
  userQuota: null,
});
