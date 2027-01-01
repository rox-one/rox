import { interfaceLanguage, t } from '@app/lib/i18n';
import { useNavigate, useParams } from '@app/lib/split-router';
import { useSplitDisplayName } from '@components/app/split-layout/layoutUtils';
import {
  usePageViewTracking,
  withAuth,
} from '@components/app/split-layout/split-router/app-route-shell';
import { SplitPanel } from '@components/app/split-panel';
import { isTouchDevice } from '@core/mobile/isTouchDevice';
import { fireAndForget } from '@core/util/fireAndForget';
import { type Accessor, Show } from 'solid-js';
import { placeTitle } from './components/place-title';
import {
  type Change,
  createProfileScreen,
  type Reading,
} from './primitives/profile-screen';
import {
  useProfileChanges,
  useProfileFactQuery,
  useProfileFactsQuery,
  useProfileStateQuery,
} from './queries/living-profile';
import { LivingProfileView } from './views/living-profile-view';
import { MobileLivingProfileView } from './views/mobile/living-profile-view';

type Query<Data> = {
  isSuccess: boolean;
  isError: boolean;
  data: Data | undefined;
  refetch: () => Promise<unknown>;
};

/** Reads `data` only when there is some: a waiting query would suspend. */
const reading = <Data, Shown>(
  query: Query<Data>,
  show: (data: Data) => Shown
): Reading<Shown> => ({
  data: () =>
    query.isSuccess && query.data !== undefined ? show(query.data) : undefined,
  failed: () => query.isError,
  retry: () => fireAndForget(query.refetch(), 'living-profile'),
});

type Mutation<Input> = {
  isPending: boolean;
  variables: Input | undefined;
  mutate: (input: Input, options?: { onSuccess?: () => void }) => void;
};

const change = <Input,>(mutation: Mutation<Input>): Change<Input> => ({
  run: (input, options) => mutation.mutate(input, options),
  pending: () => (mutation.isPending ? mutation.variables : undefined),
});

/** `/twin/:section?/:item?`: what the app learned about the person. */
export const LivingProfileRouteView = withAuth(() => {
  usePageViewTracking('living-profile');
  const params = useParams<{ section?: string; item?: string }>();
  const navigate = useNavigate();

  const state = useProfileStateQuery();
  const started: Accessor<boolean> = () =>
    state.isSuccess && state.data.profile !== null;
  const facts = useProfileFactsQuery(started);
  const fact = useProfileFactQuery(() =>
    started() && params.section === 'fact' ? params.item : undefined
  );
  const changes = useProfileChanges();
  const start = change(changes.start);

  const screen = createProfileScreen(
    {
      section: () => params.section || undefined,
      item: () => params.item || undefined,
      go: (path) =>
        fireAndForget(Promise.resolve(navigate(path)), 'living-profile'),
    },
    {
      overview: reading(state, ({ profile }) => profile),
      facts: reading(facts, (data) => data),
      fact: reading(fact, (data) => data),
    },
    {
      save: {
        run: (input, options) =>
          start.run({ ...input, language: interfaceLanguage() }, options),
        pending: start.pending,
      },
      stop: change(changes.stop),
      tell: change(changes.tell),
      confirm: change(changes.confirm),
      forget: change(changes.forget),
      erase: change(changes.erase),
      topic: change(changes.topic),
      explain: change(changes.explain),
    }
  );
  useSplitDisplayName(
    () => placeTitle(screen.place()) ?? t('livingProfile.title')
  );

  return (
    <SplitPanel.Root>
      <SplitPanel.Body>
        <Show
          // ast-grep-ignore: tsx-no-device-composition -- FE-70 view entry: single device switch between LivingProfileView and MobileLivingProfileView.
          when={isTouchDevice()}
          fallback={<LivingProfileView screen={screen} />}
        >
          <MobileLivingProfileView screen={screen} />
        </Show>
      </SplitPanel.Body>
    </SplitPanel.Root>
  );
});
