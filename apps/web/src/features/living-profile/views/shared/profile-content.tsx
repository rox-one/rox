import { t } from '@app/lib/i18n';
import { EmptyStatePanel } from '@ui';
import { Skeleton } from '@ui/components/Skeleton';
import { Match, Show, Switch } from 'solid-js';
import type { ProfilePlace } from '../../core/route';
import type { ProfileScreen, Reading } from '../../primitives/profile-screen';
import { AreaSection } from './area-section';
import { FactSection } from './fact-section';
import { SignSection } from './sign-section';
import { SourceSection } from './source-section';
import { SourcesSection } from './sources-section';
import { StartSection } from './start-section';
import { TwinSection } from './twin-section';

const at = <Kind extends ProfilePlace['kind']>(
  place: ProfilePlace | undefined,
  kind: Kind
) =>
  place?.kind === kind
    ? (place as Extract<ProfilePlace, { kind: Kind }>)
    : undefined;

/** The screen the address names, or the start while the profile is off. */
export function ProfileContent(props: { screen: ProfileScreen }) {
  const overview = () => props.screen.overview;
  const place = () => props.screen.place();
  return (
    <Show
      when={overview().data() !== undefined}
      fallback={<Waiting reading={overview()} />}
    >
      <Show
        when={overview().data()}
        fallback={<StartSection screen={props.screen} />}
      >
        {(profile) => (
          <Switch fallback={<NotFound screen={props.screen} />}>
            <Match when={at(place(), 'twin')}>
              <TwinSection screen={props.screen} profile={profile()} />
            </Match>
            <Match when={at(place(), 'fact')}>
              <Show
                when={props.screen.fact.data() !== undefined}
                fallback={<Waiting reading={props.screen.fact} />}
              >
                <Show
                  when={props.screen.fact.data()}
                  fallback={<NotFound screen={props.screen} />}
                >
                  {(detail) => (
                    <FactSection screen={props.screen} detail={detail()} />
                  )}
                </Show>
              </Show>
            </Match>
            {/* The rest lists facts, and would claim there are none. */}
            <Match when={place() && !props.screen.facts.data()}>
              <Waiting reading={props.screen.facts} />
            </Match>
            <Match when={at(place(), 'sign')}>
              <SignSection screen={props.screen} profile={profile()} />
            </Match>
            <Match when={at(place(), 'sources')}>
              <SourcesSection screen={props.screen} profile={profile()} />
            </Match>
            <Match when={at(place(), 'area')}>
              {(own) => (
                <AreaSection
                  screen={props.screen}
                  profile={profile()}
                  area={own().area}
                />
              )}
            </Match>
            <Match when={at(place(), 'source')}>
              {(own) => (
                <SourceSection
                  screen={props.screen}
                  profile={profile()}
                  source={own().source}
                />
              )}
            </Match>
          </Switch>
        )}
      </Show>
    </Show>
  );
}

function Waiting(props: { reading: Reading<unknown> }) {
  return (
    <Show
      when={props.reading.failed()}
      fallback={
        <Skeleton.Root label={t('common.loading')} class="flex flex-col gap-4">
          <Skeleton.Box radius="xl" class="h-80 w-full" />
          <Skeleton.Box radius="xl" class="h-32 w-full" />
        </Skeleton.Root>
      }
    >
      <EmptyStatePanel
        centered
        title={t('livingProfile.loadFailed')}
        primaryAction={{
          label: t('livingProfile.retry'),
          onClick: () => props.reading.retry(),
        }}
      />
    </Show>
  );
}

function NotFound(props: { screen: ProfileScreen }) {
  return (
    <EmptyStatePanel
      centered
      title={t('livingProfile.notFoundTitle')}
      description={t('livingProfile.notFoundDescription')}
      primaryAction={{
        label: t('livingProfile.backToTwin'),
        onClick: () => props.screen.open({ kind: 'twin' }),
      }}
    />
  );
}
