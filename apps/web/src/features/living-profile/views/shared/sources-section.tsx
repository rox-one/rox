import { t } from '@app/lib/i18n';
import { Button, confirmDialog } from '@ui';
import { For, Show } from 'solid-js';
import { topicLabel } from '../../components/labels';
import { RiversDrawing } from '../../components/rivers-drawing';
import { Section } from '../../components/section';
import { SourceSwitches } from '../../components/source-switches';
import {
  factsRestingOnlyOn,
  isSwitchable,
  type ProfileOverview,
} from '../../core/profile';
import { PROFILE_SOURCES, type ProfileSource } from '../../core/route';
import type { ProfileScreen } from '../../primitives/profile-screen';

/** Switches a source, asking first where guesses would go with it. */
export async function switchSource(
  screen: ProfileScreen,
  source: ProfileSource,
  on: boolean
) {
  const lost = on
    ? 0
    : factsRestingOnlyOn(source, screen.facts.data()?.facts ?? []);
  const agreed =
    lost === 0 ||
    (await confirmDialog(() => ({
      title: t('livingProfile.offTitle'),
      body: t('livingProfile.offBody', { count: lost }),
      confirmLabel: t('livingProfile.offConfirm'),
      tone: 'danger',
    })));
  if (agreed) screen.setSource(source, on);
}

/** Where facts come from, what is read, and everything that can be undone. */
export function SourcesSection(props: {
  screen: ProfileScreen;
  profile: ProfileOverview;
}) {
  const forgotten = () => props.screen.facts.data()?.forgotten ?? [];
  const closed = () => props.screen.facts.data()?.closedTopics ?? [];
  const isOn = (source: ProfileSource) =>
    props.profile.settings.sources.includes(source);
  const factsOf = (source: ProfileSource) =>
    props.profile.sources
      .find((own) => own.source === source)
      ?.areas.reduce((sum, share) => sum + share.facts, 0) ?? 0;
  const deleteAll = async () => {
    const agreed = await confirmDialog(() => ({
      title: t('livingProfile.deleteAllTitle'),
      body: t('livingProfile.deleteAllBody'),
      confirmLabel: t('livingProfile.deleteAll'),
      tone: 'danger',
    }));
    if (agreed)
      props.screen.changes.stop.run(
        {},
        { onSuccess: () => props.screen.open({ kind: 'twin' }) }
      );
  };
  return (
    <div class="grid gap-4 @5xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Section
        title={t('livingProfile.riversTitle')}
        text={
          props.profile.facts > 0
            ? t('livingProfile.riversText')
            : t('livingProfile.riversNone')
        }
        class="self-start"
      >
        <RiversDrawing
          sources={props.profile.sources}
          onSource={(source) => props.screen.open({ kind: 'source', source })}
          onArea={(area) => props.screen.open({ kind: 'area', area })}
        />
      </Section>
      <div class="flex min-w-0 flex-col gap-4">
        <Section title={t('livingProfile.whatIsRead')}>
          <SourceSwitches
            sources={PROFILE_SOURCES.filter(isSwitchable)}
            isOn={isOn}
            factsOf={factsOf}
            // Until the facts are read, nobody knows what a switch deletes.
            disabled={
              props.screen.changes.save.pending() !== undefined ||
              !props.screen.facts.data()
            }
            onChange={(source, on) => {
              void switchSource(props.screen, source, on);
            }}
          />
        </Section>
        <Section
          title={t('livingProfile.whoUses')}
          text={t('livingProfile.whoUsesText')}
        />
        <Show when={closed().length > 0}>
          <Section
            title={t('livingProfile.closed')}
            text={t('livingProfile.closedText')}
          >
            <ul class="flex flex-col">
              <For each={closed()}>
                {(topic) => (
                  <li class="flex min-h-11 items-center justify-between gap-3 text-sm text-ink">
                    {topicLabel(topic)}
                    <Button
                      variant="ghost"
                      size="sm"
                      class="touch:h-11"
                      onClick={() =>
                        props.screen.changes.topic.run({ topic, closed: false })
                      }
                    >
                      {t('livingProfile.learnAgain')}
                    </Button>
                  </li>
                )}
              </For>
            </ul>
          </Section>
        </Show>
        <Show when={forgotten().length > 0}>
          <Section
            title={t('livingProfile.forgotten')}
            text={t('livingProfile.forgottenText')}
          >
            <ul class="flex flex-col">
              <For each={forgotten()}>
                {(fact) => (
                  <li class="flex min-h-11 items-center justify-between gap-3 text-sm text-ink">
                    <span class="min-w-0 wrap-anywhere">{fact.text}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      class="touch:h-11"
                      disabled={props.screen.isSaving(fact.id)}
                      onClick={() =>
                        props.screen.changes.erase.run({ id: fact.id })
                      }
                    >
                      {t('livingProfile.erase')}
                    </Button>
                  </li>
                )}
              </For>
            </ul>
          </Section>
        </Show>
        <Section
          title={t('livingProfile.deleteAll')}
          text={t('livingProfile.deleteAllText')}
        >
          <Button
            variant="danger"
            size="md"
            class="self-start touch:h-11"
            disabled={props.screen.changes.stop.pending() !== undefined}
            onClick={() => {
              void deleteAll();
            }}
          >
            {t('livingProfile.deleteAll')}
          </Button>
        </Section>
      </div>
    </div>
  );
}
