import { t } from '@app/lib/i18n';
import { Card } from '@ui';
import { For, Show } from 'solid-js';
import { BigNumber } from '../../components/big-number';
import { shortDate } from '../../components/labels';
import { Section } from '../../components/section';
import { SignDrawing } from '../../components/sign-drawing';
import type { SignLine } from '../../core/drawing';
import {
  freshness,
  growthMoments,
  type ProfileOverview,
} from '../../core/profile';
import type { ProfileArea } from '../../core/route';
import type { ProfileScreen } from '../../primitives/profile-screen';
import { FactList } from './fact-list';

const GROWTH_STEPS = 4;

/** The sign: every line is one fact, and how it has grown. */
export function SignSection(props: {
  screen: ProfileScreen;
  profile: ProfileOverview;
}) {
  const facts = () => props.screen.facts.data()?.facts ?? [];
  const now = props.screen.now();
  /** The lines of an area as they stood at a moment. */
  const linesAt =
    (moment: Date) =>
    (area: ProfileArea): SignLine[] =>
      facts()
        .filter(
          (fact) =>
            fact.area === area && Date.parse(fact.noticedAt) <= moment.getTime()
        )
        .map((fact) => ({
          length: fact.confidence / 100,
          brightness: freshness(fact.supportedAt, now),
        }));
  const newest = () =>
    facts().reduce<ReturnType<typeof facts>[number] | undefined>(
      (latest, fact) =>
        latest && Date.parse(latest.noticedAt) >= Date.parse(fact.noticedAt)
          ? latest
          : fact,
      undefined
    );
  const moments = () =>
    growthMoments(props.profile.settings.startedAt, now, GROWTH_STEPS);
  return (
    <div class="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <Card variant="raised" class="gap-6 p-4 @2xl:p-6 @3xl:flex-row">
        <div class="flex flex-col gap-4 @3xl:w-64 @3xl:shrink-0">
          <h1 class="sr-only">{t('livingProfile.sign')}</h1>
          <BigNumber value={facts().length}>
            {facts().length > 0
              ? t('livingProfile.signText')
              : t('livingProfile.signEmpty')}
          </BigNumber>
        </div>
        <SignDrawing
          linesOf={linesAt(now)}
          label={t('livingProfile.signLabel', { count: facts().length })}
          class="mx-auto aspect-square w-full max-w-lg"
        />
      </Card>
      <Show when={newest()}>
        {(fact) => (
          <Section title={t('livingProfile.newLine')}>
            <FactList screen={props.screen} facts={[fact()]} showArea />
          </Section>
        )}
      </Show>
      <Show when={moments().length > 1}>
        <Section title={t('livingProfile.history')}>
          <ul class="grid grid-cols-2 gap-4 @2xl:grid-cols-4">
            <For each={moments()}>
              {(moment) => (
                <li class="flex flex-col items-center gap-1">
                  <SignDrawing
                    linesOf={linesAt(moment)}
                    class="aspect-square w-full max-w-40"
                  />
                  <span class="text-xs text-ink-muted">
                    {shortDate(moment)}
                  </span>
                </li>
              )}
            </For>
          </ul>
        </Section>
      </Show>
    </div>
  );
}
