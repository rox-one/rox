import { t } from '@app/lib/i18n';
import { Button } from '@ui';
import { Show } from 'solid-js';
import { match } from 'ts-pattern';
import type { AnswerPhase } from '../../core/session-answer';

/** What became of the person's answer to a request. */
export function AskStatus(props: { phase: AnswerPhase }) {
  const text = () =>
    match(props.phase)
      .with('idle', () => undefined)
      .with('sending', () => t('homeWidgets.answerSending'))
      .with('sent', () => t('homeWidgets.askSent'))
      .with('failed', () => t('homeWidgets.answerFailed'))
      .with('moved_on', () => t('homeWidgets.askMovedOn'))
      .exhaustive();
  return (
    <p role="status" class="text-xs text-ink-muted empty:hidden">
      {text()}
    </p>
  );
}

/** One request for permission, whole, and the two answers to it. */
export function SessionAskPrompt(props: {
  /** The session, for a screen reader: several can ask at once. */
  name: string;
  /** What the agent wants, as a sentence. */
  sentence: string;
  /** The command, the paths or the arguments. */
  text: string;
  phase: AnswerPhase;
  onAnswer: (allow: boolean) => void;
  /** Undefined where the session opens another way. */
  onOpen?: () => void;
}) {
  const sending = () => props.phase === 'sending';
  return (
    <div class="flex flex-col gap-2">
      <p class="text-sm text-ink wrap-break-word">{props.sentence}</p>
      <Show when={props.text}>
        <pre class="rounded-lg bg-hover px-2.5 py-2 font-mono text-xs leading-5 whitespace-pre-wrap text-ink wrap-anywhere">
          {props.text}
        </pre>
      </Show>
      <div class="flex flex-wrap gap-2">
        <Show when={props.phase !== 'sent'}>
          <Button
            variant="primary"
            size="sm"
            disabled={sending()}
            aria-label={t('homeWidgets.allowNamed', { name: props.name })}
            onClick={() => props.onAnswer(true)}
          >
            {t('homeWidgets.allow')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={sending()}
            aria-label={t('homeWidgets.denyNamed', { name: props.name })}
            onClick={() => props.onAnswer(false)}
          >
            {t('homeWidgets.deny')}
          </Button>
        </Show>
        <Show when={props.onOpen}>
          {(open) => (
            <Button variant="ghost" size="sm" onClick={() => open()()}>
              {t('homeWidgets.openSession')}
            </Button>
          )}
        </Show>
      </div>
      <AskStatus phase={props.phase} />
    </div>
  );
}
