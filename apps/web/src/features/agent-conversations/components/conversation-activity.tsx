import { t } from '@app/lib/i18n';
import { Button } from '@ui';
import { Show } from 'solid-js';

/** Messages waiting their turn, and how the last attempt ended. */
export function ConversationActivity(props: {
  queued: number;
  failed?: 'failed' | 'stopped' | 'interrupted';
  canRetry: boolean;
  pending: boolean;
  onRetry: () => void;
}) {
  return (
    <Show when={props.queued > 0 || props.failed}>
      <div class="flex items-center justify-between gap-3 px-4 py-2 text-sm text-ink-muted">
        <div role="status" aria-live="polite">
          <Show when={props.queued > 0}>
            {t('agentCards.queuedCount', { count: props.queued })}
          </Show>
          <Show when={props.queued === 0 && props.failed}>
            {props.failed === 'interrupted'
              ? t('agentCards.conversationInterrupted')
              : props.failed === 'stopped'
                ? t('agentCards.attemptStopped')
                : t('agentCards.attemptFailed')}
          </Show>
        </div>
        <Show when={props.failed && props.canRetry}>
          <Button
            variant="ghost"
            size="sm"
            disabled={props.pending}
            onClick={props.onRetry}
          >
            {t('agentCards.retryMessage')}
          </Button>
        </Show>
      </div>
    </Show>
  );
}
