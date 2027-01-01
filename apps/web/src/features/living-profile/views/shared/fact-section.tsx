import { t } from '@app/lib/i18n';
import CheckIcon from '@icon/system/regular/check.svg';
import PencilIcon from '@icon/system/regular/pencil-simple.svg';
import TrashIcon from '@icon/system/regular/trash.svg';
import { Badge, Button, Card, confirmDialog } from '@ui';
import { createSignal, For, Show } from 'solid-js';
import { AnswerForm } from '../../components/answer-form';
import { AreaName } from '../../components/area-name';
import { changeLabel, shortDate, topicLabel } from '../../components/labels';
import { Section } from '../../components/section';
import { SourceIcon } from '../../components/source-icon';
import type { ProfileFactDetail } from '../../core/profile';
import type { ProfileScreen } from '../../primitives/profile-screen';
import { PredictionList } from './prediction-list';

/** One fact: what it rests on, how it changed, and the person's say. */
export function FactSection(props: {
  screen: ProfileScreen;
  detail: ProfileFactDetail;
}) {
  const fact = () => props.detail.fact;
  const [correcting, setCorrecting] = createSignal(false);
  const saving = () => props.screen.isSaving(fact().id);
  const date = () => shortDate(fact().supportedAt);
  const remove = async () => {
    const { id, area } = fact();
    const agreed = await confirmDialog(() => ({
      title: t('livingProfile.deleteTitle'),
      body: t('livingProfile.deleteBody'),
      confirmLabel: t('livingProfile.deleteForGood'),
      tone: 'danger',
    }));
    if (agreed)
      props.screen.changes.forget.run(
        { id },
        { onSuccess: () => props.screen.open({ kind: 'area', area }) }
      );
  };
  return (
    <div class="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <Card variant="raised" class="gap-4 p-4 @2xl:p-6">
        <p class="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <AreaName area={fact().area} />
          <span>{topicLabel(fact().topic)}</span>
          <Badge
            variant={fact().status === 'confirmed' ? 'success' : 'outline'}
            size="xs"
          >
            {fact().status === 'confirmed'
              ? t('livingProfile.agreed')
              : t('livingProfile.guess')}
          </Badge>
        </p>
        <Show
          when={!correcting()}
          fallback={
            <AnswerForm
              label={t('livingProfile.correct')}
              initial={fact().text}
              saving={saving()}
              onSave={(text) =>
                props.screen.changes.confirm.run(
                  { id: fact().id, text },
                  { onSuccess: () => setCorrecting(false) }
                )
              }
              onCancel={() => setCorrecting(false)}
            />
          }
        >
          <h1 class="text-xl font-semibold text-balance text-ink wrap-anywhere">
            {fact().text}
          </h1>
          <p class="text-sm leading-5 text-ink-muted">
            {fact().status === 'confirmed'
              ? t('livingProfile.factConfirmedText', { date: date() })
              : t('livingProfile.factGuessText', {
                  percent: fact().confidence,
                  date: date(),
                })}
          </p>
          <div class="flex flex-wrap gap-2">
            <Show when={fact().status === 'guess'}>
              <Button
                variant="primary"
                size="md"
                class="touch:h-11"
                disabled={saving()}
                onClick={() =>
                  props.screen.changes.confirm.run({ id: fact().id })
                }
              >
                <CheckIcon class="size-4" aria-hidden="true" />
                {t('livingProfile.right')}
              </Button>
            </Show>
            <Button
              variant="secondary"
              size="md"
              class="touch:h-11"
              disabled={saving()}
              onClick={() => setCorrecting(true)}
            >
              <PencilIcon class="size-4" aria-hidden="true" />
              {t('livingProfile.correct')}
            </Button>
            <Button
              variant="danger-ghost"
              size="md"
              class="touch:h-11"
              disabled={saving()}
              onClick={() => {
                void remove();
              }}
            >
              <TrashIcon class="size-4" aria-hidden="true" />
              {t('livingProfile.deleteForGood')}
            </Button>
          </div>
        </Show>
      </Card>
      <div class="grid gap-4 @3xl:grid-cols-2">
        <Section
          title={t('livingProfile.evidence')}
          text={
            props.detail.evidence.length === 0
              ? t('livingProfile.evidenceNone')
              : undefined
          }
        >
          <ul class="flex flex-col">
            <For each={props.detail.evidence}>
              {(evidence) => (
                <li class="flex gap-3 border-b border-edge-muted py-2.5 last:border-b-0">
                  <SourceIcon
                    source={evidence.source}
                    class="mt-0.5 size-4 shrink-0 text-ink-muted"
                  />
                  <span class="min-w-0 flex-1 text-sm text-ink wrap-anywhere">
                    {evidence.text}
                  </span>
                  <span class="shrink-0 text-xs leading-5 text-ink-muted">
                    {shortDate(evidence.observedAt)}
                  </span>
                </li>
              )}
            </For>
          </ul>
        </Section>
        <Section title={t('livingProfile.history')} class="self-start">
          <ol class="flex flex-col">
            <For each={props.detail.history}>
              {(entry) => (
                <li class="flex items-baseline gap-3 border-b border-edge-muted py-2.5 text-sm text-ink last:border-b-0">
                  <span class="min-w-0 flex-1">
                    {changeLabel(entry.change)}
                  </span>
                  <span class="text-xs text-ink-muted tabular-nums">
                    {t('livingProfile.sureBy', { percent: entry.confidence })}
                  </span>
                  <span class="text-xs text-ink-muted">
                    {shortDate(entry.changedAt)}
                  </span>
                </li>
              )}
            </For>
          </ol>
        </Section>
      </div>
      <Show when={props.detail.predictions.length > 0}>
        <Section title={t('livingProfile.guessesFrom')}>
          <PredictionList
            screen={props.screen}
            predictions={props.detail.predictions}
            onFact
          />
        </Section>
      </Show>
    </div>
  );
}
