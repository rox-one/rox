import { t } from '@app/lib/i18n';
import CheckIcon from '@icon/system/regular/check.svg';
import ClockIcon from '@icon/system/regular/clock.svg';
import QuestionIcon from '@icon/system/regular/question.svg';
import XIcon from '@icon/system/regular/x.svg';
import { Button } from '@ui';
import { cn } from '@ui/utils/classname';
import { Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { match } from 'ts-pattern';
import type { Explanation, ProfilePrediction } from '../core/profile';
import { AreaName } from './area-name';
import { shortDate } from './labels';

const OUTCOMES = {
  hit: { icon: CheckIcon, tone: 'bg-success-bg text-success' },
  miss: { icon: XIcon, tone: 'bg-failure-bg text-failure' },
  open: { icon: ClockIcon, tone: 'bg-accent-bg text-accent' },
  unclear: { icon: QuestionIcon, tone: 'bg-control text-ink-muted' },
};

/** What the app expected the person to do, and whether they did. */
export function PredictionRow(props: {
  prediction: ProfilePrediction;
  saving: boolean;
  onOpen?: () => void;
  onExplain: (explanation: Explanation) => void;
}) {
  const outcome = () =>
    match(props.prediction.outcome)
      .with('hit', () => t('livingProfile.checkHit'))
      .with('miss', () => t('livingProfile.checkMiss'))
      .with('open', () =>
        t('livingProfile.checkDue', { date: shortDate(props.prediction.dueAt) })
      )
      .with('unclear', () => t('livingProfile.checkUnclear'))
      .exhaustive();
  const explained = () =>
    match(props.prediction.explanation)
      .with('exception', () => t('livingProfile.saidException'))
      .with('changed', () => t('livingProfile.saidChanged'))
      .otherwise(() => undefined);
  return (
    <li class="flex gap-3 border-b border-edge-muted py-3 last:border-b-0">
      <span
        class={cn(
          'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full',
          OUTCOMES[props.prediction.outcome].tone
        )}
      >
        <Dynamic
          component={OUTCOMES[props.prediction.outcome].icon}
          class="size-3.5"
          aria-hidden="true"
        />
      </span>
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <Show
          when={props.onOpen}
          fallback={
            <p class="text-sm font-medium text-ink wrap-anywhere">
              {props.prediction.text}
            </p>
          }
        >
          {(open) => (
            <button
              type="button"
              class="rounded text-left text-sm font-medium text-ink outline-none wrap-anywhere not-touch:hover:underline keyboard:focus-visible:ring-2 keyboard:focus-visible:ring-edge-focus"
              onClick={() => open()()}
            >
              {props.prediction.text}
            </button>
          )}
        </Show>
        <p class="flex flex-wrap items-center gap-x-2 text-xs leading-5 text-ink-muted">
          <AreaName area={props.prediction.area} />
          <span>{outcome()}</span>
          <Show when={props.prediction.outcomeText}>
            {(text) => <span class="wrap-anywhere">{text()}</span>}
          </Show>
        </p>
        <Show when={props.prediction.outcome === 'miss'}>
          <Show
            when={explained()}
            fallback={
              <div class="flex flex-wrap items-center gap-2 pt-1">
                <span class="text-xs text-ink-muted">
                  {t('livingProfile.whatWasIt')}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  class="touch:h-11"
                  disabled={props.saving}
                  onClick={() => props.onExplain('exception')}
                >
                  {t('livingProfile.exception')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  class="touch:h-11"
                  disabled={props.saving}
                  onClick={() => props.onExplain('changed')}
                >
                  {t('livingProfile.ruleChanged')}
                </Button>
              </div>
            }
          >
            {(text) => <p class="text-xs text-ink-muted">{text()}</p>}
          </Show>
        </Show>
      </div>
    </li>
  );
}
