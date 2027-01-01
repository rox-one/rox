import { t } from '@app/lib/i18n';
import { Card } from '@ui';
import { cn } from '@ui/utils/classname';
import { For, Show } from 'solid-js';
import { AreaName } from '../../components/area-name';
import { BigNumber } from '../../components/big-number';
import { dateAndTime } from '../../components/labels';
import { LevelTrack } from '../../components/level-track';
import { Section } from '../../components/section';
import { TwinDrawing } from '../../components/twin-drawing';
import { type ProfileOverview, unjudged } from '../../core/profile';
import type { ProfileArea } from '../../core/route';
import type { ProfileScreen } from '../../primitives/profile-screen';
import { FactList } from './fact-list';
import { PredictionList } from './prediction-list';

/** Guesses asked about at once: few enough to answer in passing. */
const ASKED_AT_ONCE = 3;

/** The twin: how often its guesses come true, where not, and the checks. */
export function TwinSection(props: {
  screen: ProfileScreen;
  profile: ProfileOverview;
}) {
  const progress = (area: ProfileArea) =>
    props.profile.areas.find((own) => own.area === area);
  const asked = () =>
    unjudged(props.screen.facts.data()?.facts ?? []).slice(0, ASKED_AT_ONCE);
  const checked = () => props.profile.accuracy.checked > 0;
  return (
    <div class="grid gap-4 @5xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
      <div class="flex min-w-0 flex-col gap-4">
        <Card variant="raised" class="gap-4 p-4 @2xl:p-6">
          <div class="flex flex-col gap-4 @3xl:flex-row">
            <div class="flex flex-col gap-5 @3xl:w-60 @3xl:shrink-0">
              <h1 class="sr-only">{t('livingProfile.title')}</h1>
              <BigNumber
                value={props.profile.accuracy.hits}
                suffix={
                  checked()
                    ? t('livingProfile.outOf', {
                        checked: props.profile.accuracy.checked,
                      })
                    : undefined
                }
              >
                {checked()
                  ? t('livingProfile.hitsText')
                  : t('livingProfile.noChecks')}
              </BigNumber>
              <ul class="flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink-muted @3xl:flex-col">
                <Legend line="bg-blue">{t('livingProfile.legendYou')}</Legend>
                <Show when={checked()}>
                  <Legend line="bg-violet">
                    {t('livingProfile.legendRox')}
                  </Legend>
                  <Legend line="bg-red">{t('livingProfile.legendMiss')}</Legend>
                </Show>
              </ul>
              <p class="mt-auto text-xs leading-5 text-ink-muted">
                {t('livingProfile.factsCount', { count: props.profile.facts })}
                <Show when={props.profile.settings.lastReadAt}>
                  {(at) => (
                    <>
                      <br />
                      {t('livingProfile.readAt', { date: dateAndTime(at()) })}
                    </>
                  )}
                </Show>
              </p>
            </div>
            <div class="min-w-0 flex-1">
              <TwinDrawing
                accuracyOf={(area) =>
                  progress(area)?.accuracy ?? { hits: 0, checked: 0 }
                }
                onArea={(area) => props.screen.open({ kind: 'area', area })}
              />
            </div>
          </div>
          <LevelTrack understanding={props.profile.understanding} />
        </Card>
        <Show when={!props.profile.settings.lastReadAt}>
          <Section
            title={t('livingProfile.firstReadTitle')}
            text={t('livingProfile.firstReadText')}
          >
            {null}
          </Section>
        </Show>
        <Show
          when={props.profile.settings.lastReadAt && props.profile.facts === 0}
        >
          <Section
            title={t('livingProfile.nothingYet')}
            text={t('livingProfile.nothingYetText')}
          >
            {null}
          </Section>
        </Show>
        <Section title={t('livingProfile.areas')}>
          <ul class="grid grid-cols-2 gap-x-3 @2xl:grid-cols-3 @4xl:grid-cols-4">
            <For each={props.profile.areas}>
              {(own) => (
                <li class="min-w-0">
                  <button
                    type="button"
                    class="flex h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-ink outline-none not-touch:hover:bg-hover keyboard:focus-visible:ring-2 keyboard:focus-visible:ring-edge-focus touch:h-11"
                    onClick={() =>
                      props.screen.open({ kind: 'area', area: own.area })
                    }
                  >
                    <AreaName area={own.area} class="flex-1" />
                    <span class="text-xs text-ink-muted tabular-nums">
                      {own.facts}
                    </span>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </Section>
      </div>
      <div class="flex min-w-0 flex-col gap-4">
        <Show when={asked().length > 0}>
          <Section title={t('livingProfile.review')}>
            <FactList screen={props.screen} facts={asked()} showArea />
          </Section>
        </Show>
        <Section
          title={t('livingProfile.checks')}
          text={
            props.profile.predictions.length === 0
              ? t('livingProfile.checksNone')
              : undefined
          }
        >
          <PredictionList
            screen={props.screen}
            predictions={props.profile.predictions}
          />
        </Section>
      </div>
    </div>
  );
}

function Legend(props: { line: string; children: string }) {
  return (
    <li class="flex items-center gap-2">
      <span
        aria-hidden="true"
        class={cn('h-0.5 w-5 shrink-0 rounded-full', props.line)}
      />
      {props.children}
    </li>
  );
}
