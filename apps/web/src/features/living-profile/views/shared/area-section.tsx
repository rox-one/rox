import { t } from '@app/lib/i18n';
import { Button, Card } from '@ui';
import { createSignal, For, Show } from 'solid-js';
import { AnswerForm } from '../../components/answer-form';
import { AreaName } from '../../components/area-name';
import { BigNumber } from '../../components/big-number';
import {
  sourceLabel,
  topicLabel,
  topicQuestion,
} from '../../components/labels';
import { Section } from '../../components/section';
import { SourceIcon } from '../../components/source-icon';
import type { ProfileOverview, ProfileTopic } from '../../core/profile';
import type { ProfileArea } from '../../core/route';
import type { ProfileScreen } from '../../primitives/profile-screen';
import { FactList } from './fact-list';
import { PredictionList } from './prediction-list';

/** One area: what is known, how it is known, and what is not yet. */
export function AreaSection(props: {
  screen: ProfileScreen;
  profile: ProfileOverview;
  area: ProfileArea;
}) {
  const progress = () =>
    props.profile.areas.find((own) => own.area === props.area);
  const accuracy = () => progress()?.accuracy ?? { hits: 0, checked: 0 };
  const facts = () =>
    (props.screen.facts.data()?.facts ?? []).filter(
      (fact) => fact.area === props.area
    );
  const predictions = () =>
    props.profile.predictions.filter((own) => own.area === props.area);
  const origins = () =>
    props.profile.sources
      .map((own) => ({
        source: own.source,
        facts: own.areas.find((share) => share.area === props.area)?.facts ?? 0,
      }))
      .filter((own) => own.facts > 0);
  return (
    <div class="grid gap-4 @4xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <Card variant="raised" class="gap-5 self-start p-4 @2xl:p-6">
        <h1 class="text-lg font-semibold text-ink">
          <AreaName area={props.area} />
        </h1>
        <Show
          when={accuracy().checked > 0}
          fallback={
            <BigNumber value={progress()?.facts ?? 0}>
              {t('livingProfile.areaNoHits')}
            </BigNumber>
          }
        >
          <BigNumber
            value={accuracy().hits}
            suffix={t('livingProfile.outOf', { checked: accuracy().checked })}
          >
            {t('livingProfile.areaHits')}
          </BigNumber>
        </Show>
        <section class="flex flex-col gap-1">
          <h2 class="text-sm font-semibold text-ink">
            {t('livingProfile.areaFacts')}
          </h2>
          <Show
            when={facts().length > 0}
            fallback={
              <p class="text-sm text-ink-muted">
                {t('livingProfile.areaEmpty')}
              </p>
            }
          >
            <FactList screen={props.screen} facts={facts()} />
          </Show>
        </section>
      </Card>
      <div class="flex min-w-0 flex-col gap-4">
        <Section
          title={t('livingProfile.gaps')}
          text={
            progress()?.gaps.length ? undefined : t('livingProfile.gapsNone')
          }
        >
          <ul class="flex flex-col">
            <For each={progress()?.gaps}>
              {(topic) => <Gap screen={props.screen} topic={topic} />}
            </For>
          </ul>
        </Section>
        <Show when={origins().length > 0}>
          <Section title={t('livingProfile.fromWhere')}>
            <ul class="flex flex-col">
              <For each={origins()}>
                {(own) => (
                  <li>
                    <button
                      type="button"
                      class="flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm text-ink outline-none not-touch:hover:bg-hover keyboard:focus-visible:ring-2 keyboard:focus-visible:ring-edge-focus touch:h-11"
                      onClick={() =>
                        props.screen.open({
                          kind: 'source',
                          source: own.source,
                        })
                      }
                    >
                      <SourceIcon source={own.source} />
                      <span class="min-w-0 flex-1 truncate">
                        {sourceLabel(own.source)}
                      </span>
                      <span class="text-ink-muted tabular-nums">
                        {own.facts}
                      </span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </Section>
        </Show>
        <Show when={predictions().length > 0}>
          <Section title={t('livingProfile.checks')}>
            <PredictionList screen={props.screen} predictions={predictions()} />
          </Section>
        </Show>
      </div>
    </div>
  );
}

/** A question nothing answers yet: tell it, or say not to learn it. */
function Gap(props: { screen: ProfileScreen; topic: ProfileTopic }) {
  /** Kept through a retry, so that one answer is never stored twice. */
  const [key, setKey] = createSignal<string>();
  const saving = () =>
    props.screen.changes.tell.pending()?.topic === props.topic;
  return (
    <li class="flex flex-col gap-2 border-b border-edge-muted py-3 last:border-b-0">
      <p class="flex flex-col text-sm text-ink">
        <span class="text-xs text-ink-muted">{topicLabel(props.topic)}</span>
        {topicQuestion(props.topic)}
      </p>
      <Show
        when={key()}
        fallback={
          <div class="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              class="touch:h-11"
              onClick={() => setKey(crypto.randomUUID())}
            >
              {t('livingProfile.tell')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              class="touch:h-11"
              disabled={
                props.screen.changes.topic.pending()?.topic === props.topic
              }
              onClick={() =>
                props.screen.changes.topic.run({
                  topic: props.topic,
                  closed: true,
                })
              }
            >
              {t('livingProfile.dontAsk')}
            </Button>
          </div>
        }
      >
        {(own) => (
          <AnswerForm
            label={t('livingProfile.answerLabel')}
            saving={saving()}
            onSave={(text) =>
              props.screen.changes.tell.run(
                { topic: props.topic, text, key: own() },
                { onSuccess: () => setKey(undefined) }
              )
            }
            onCancel={() => setKey(undefined)}
          />
        )}
      </Show>
    </li>
  );
}
