import { t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';
import { ThrownResultError, throwOnErr } from '@core/util/result';
import { queryClient } from '@queries/client';
import { Telemetry } from '@rox-one/observability';
import { authServiceClient } from '@service-auth/client';
import { queryOptions, useMutation, useQuery } from '@tanstack/solid-query';
import type { Accessor } from 'solid-js';
import type {
  Explanation,
  ProfileFactDetail,
  ProfileFacts,
  ProfileOverview,
  ProfileTopic,
} from '../core/profile';
import type { ProfileSource } from '../core/route';
import { livingProfileKeys } from './keys';

/** The app reads at night; a new profile gets its first facts in minutes. */
const FIRST_READ_POLL_MS = 30_000;

type ProfileState = { profile: ProfileOverview | null };

const fetchState = async (): Promise<ProfileState> => {
  const { profile } = await throwOnErr(() =>
    authServiceClient.getLivingProfile()
  );
  return { profile: profile ?? null };
};

const awaitsFirstRead = (state: ProfileState | undefined) =>
  !!state?.profile && !state.profile.settings.lastReadAt;

const stateOptions = () =>
  queryOptions({
    queryKey: livingProfileKeys.state.queryKey,
    queryFn: fetchState,
    staleTime: 5 * 60_000,
    throwOnError: false,
    refetchInterval: (query) =>
      awaitsFirstRead(query.state.data) ? FIRST_READ_POLL_MS : false,
  });

/** The profile at a glance; `null` while it is off. */
export const useProfileStateQuery = (enabled: Accessor<boolean> = () => true) =>
  useQuery(() => ({ ...stateOptions(), enabled: enabled() }));

const fetchFacts = (): Promise<ProfileFacts> =>
  throwOnErr(() => authServiceClient.getLivingProfileFacts());

const factsOptions = () =>
  queryOptions({
    queryKey: livingProfileKeys.facts.queryKey,
    queryFn: fetchFacts,
    reconcile: 'id',
    staleTime: 60_000,
    throwOnError: false,
  });

export const useProfileFactsQuery = (enabled: Accessor<boolean>) =>
  useQuery(() => ({ ...factsOptions(), enabled: enabled() }));

const fetchFact =
  (id: string) => async (): Promise<ProfileFactDetail | null> => {
    const answer = await authServiceClient.getLivingProfileFact(id);
    if (answer.isOk()) return answer.value;
    // A fact deleted in another window is gone, not broken.
    if (answer.error.some((error) => error.code === 'NOT_FOUND')) return null;
    throw new ThrownResultError(answer.error);
  };

const factOptions = (id: string) =>
  queryOptions({
    queryKey: livingProfileKeys.fact(id).queryKey,
    queryFn: fetchFact(id),
    staleTime: 60_000,
    throwOnError: false,
  });

/** One fact with its evidence; `null` when there is no such fact. */
export const useProfileFactQuery = (id: Accessor<string | undefined>) =>
  useQuery(() => ({ ...factOptions(id() ?? ''), enabled: !!id() }));

const refreshProfile = () =>
  queryClient.invalidateQueries({ queryKey: livingProfileKeys._def });

const reportFailure = () => toast.failure(t('livingProfile.saveFailed'));

/** The person's own changes, each shown after the server has kept it. */
const change = <Input>(
  name: string,
  run: (input: Input) => Promise<unknown>
) => ({
  // One at a time, so that quick switches end as the last one says.
  scope: { id: 'living-profile' },
  mutationFn: (input: Input) =>
    Telemetry.span(`living_profile.${name}`, () => run(input)),
  onError: reportFailure,
  onSettled: refreshProfile,
});

const startOptions = () =>
  change(
    'save',
    (input: { sources: readonly ProfileSource[]; language: string }) =>
      throwOnErr(() =>
        authServiceClient.saveLivingProfile({
          sources: [...input.sources],
          language: input.language,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        })
      )
  );

const stopOptions = () =>
  change<object>('delete', () =>
    throwOnErr(() => authServiceClient.deleteLivingProfile())
  );

const tellOptions = () =>
  change('tell', (input: { topic: ProfileTopic; text: string; key: string }) =>
    throwOnErr(() => authServiceClient.tellLivingProfile(input))
  );

const confirmOptions = () =>
  change('confirm', (input: { id: string; text?: string }) =>
    throwOnErr(() =>
      authServiceClient.confirmLivingProfileFact(input.id, input.text)
    )
  );

const forgetOptions = () =>
  change('forget', (input: { id: string }) =>
    throwOnErr(() => authServiceClient.forgetLivingProfileFact(input.id))
  );

const eraseOptions = () =>
  change('erase', (input: { id: string }) =>
    throwOnErr(() =>
      authServiceClient.eraseForgottenLivingProfileFact(input.id)
    )
  );

const topicOptions = () =>
  change('topic', (input: { topic: ProfileTopic; closed: boolean }) =>
    throwOnErr(() =>
      authServiceClient.setLivingProfileTopic(input.topic, input.closed)
    )
  );

const explainOptions = () =>
  change('explain', (input: { id: string; explanation: Explanation }) =>
    throwOnErr(() =>
      authServiceClient.explainLivingProfilePrediction(
        input.id,
        input.explanation
      )
    )
  );

/** Everything a person can change in their profile. */
export const useProfileChanges = () => ({
  start: useMutation(startOptions),
  stop: useMutation(stopOptions),
  tell: useMutation(tellOptions),
  confirm: useMutation(confirmOptions),
  forget: useMutation(forgetOptions),
  erase: useMutation(eraseOptions),
  topic: useMutation(topicOptions),
  explain: useMutation(explainOptions),
});

export type ProfileChanges = ReturnType<typeof useProfileChanges>;
