import { t } from '@app/lib/i18n';
import { Button } from '@ui';
import { Skeleton } from '@ui/components/Skeleton';
import { Show } from 'solid-js';

export function ConversationNotice(props: {
  state: 'loading' | 'error' | 'unavailable';
  onRetry: () => void;
}) {
  return (
    <div
      class="flex items-center justify-between gap-3 px-4 py-3 text-sm text-ink-muted"
      role="status"
    >
      <Show
        when={props.state !== 'loading'}
        fallback={
          <Skeleton.Root label={t('agentCards.loadingConversation')}>
            <Skeleton.Line size="sm" width={180} />
          </Skeleton.Root>
        }
      >
        <span>
          {props.state === 'error'
            ? t('agentCards.conversationFailed')
            : t('agentCards.agentUnavailable')}
        </span>
      </Show>
      <Show when={props.state === 'error'}>
        <Button variant="ghost" size="sm" onClick={props.onRetry}>
          {t('agentCards.tryAgain')}
        </Button>
      </Show>
    </div>
  );
}
