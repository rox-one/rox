import { AnswerForm } from '@app/features/living-profile/components/answer-form';
import { t } from '@app/lib/i18n';
import type {
  AskedQuestion,
  QuestionAnswer,
} from '@service-scheduled-action/generated/schemas';
import { Button } from '@ui';
import { createSignal, For, Match, Show, Switch } from 'solid-js';

/** The answers under a bot's question, or what became of it. */
export function QuestionCard(props: {
  question: AskedQuestion;
  saving: boolean;
  /** What the owner just answered here. It isn't kept with the question. */
  said: string | undefined;
  onAnswer(answer: QuestionAnswer): void;
  onOpenProfile(): void;
}) {
  const [writing, setWriting] = createSignal(false);
  const tell = (text: string) => props.onAnswer({ answer: 'tell', text });

  return (
    <div
      role="group"
      aria-label={t('botInitiative.questionLabel')}
      class="mt-2 grid min-w-0 gap-2"
      data-question-state={props.question.state}
    >
      <Switch>
        <Match when={props.question.state === 'open' && writing()}>
          <AnswerForm
            label={props.question.text}
            saving={props.saving}
            onSave={tell}
            onCancel={() => setWriting(false)}
          />
        </Match>
        <Match when={props.question.state === 'open'}>
          <div class="flex min-w-0 flex-wrap gap-1.5">
            <For each={props.question.options}>
              {(option) => (
                <Button
                  variant="secondary"
                  size="sm"
                  class="h-auto min-h-7 max-w-full whitespace-normal wrap-anywhere text-left touch:min-h-11"
                  disabled={props.saving}
                  onClick={() => tell(option)}
                >
                  {option}
                </Button>
              )}
            </For>
          </div>
          <div class="flex min-w-0 flex-wrap gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              class="touch:h-11"
              disabled={props.saving}
              onClick={() => setWriting(true)}
            >
              {t('botInitiative.ownAnswer')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              class="touch:h-11"
              disabled={props.saving}
              onClick={() => props.onAnswer({ answer: 'close' })}
            >
              {t('botInitiative.dontAsk')}
            </Button>
          </div>
          <p class="text-xs text-ink-muted">{t('botInitiative.answerStays')}</p>
        </Match>
        <Match when={props.question.state === 'answered'}>
          <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
            <span role="status" class="min-w-0 wrap-anywhere">
              <Show
                when={props.said}
                fallback={t('botInitiative.answeredBefore')}
              >
                {(answer) =>
                  t('botInitiative.answeredWith', { answer: answer() })
                }
              </Show>
            </span>
            <Button
              variant="ghost"
              size="sm"
              class="touch:h-11"
              onClick={() => props.onOpenProfile()}
            >
              {t('botInitiative.openProfile')}
            </Button>
          </div>
        </Match>
        <Match when={true}>
          <span role="status" class="text-sm text-ink-muted">
            {t('botInitiative.questionClosed')}
          </span>
        </Match>
      </Switch>
    </div>
  );
}
