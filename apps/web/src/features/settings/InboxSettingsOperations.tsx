import { t } from '@app/lib/i18n';
import type { MailboxSettingsOperation } from '@service-email/generated/schemas';
import { For, Show } from 'solid-js';
import { useInboxSettingsOperations } from './queries/inbox-settings-operations';

function changeLabel(operation: MailboxSettingsOperation) {
  switch (operation.kind) {
    case 'create_label':
      return t('settingsMail.createLabel', { name: operation.resource });
    case 'delete_label':
      return t('settingsMail.deleteLabel', { name: operation.resource });
    case 'sender_block':
      return operation.enabled
        ? t('settingsMail.blockSender', { sender: operation.resource })
        : t('settingsMail.unblockSender', { sender: operation.resource });
  }
}

export function InboxSettingsOperations(props: { linkId: string }) {
  const operations = useInboxSettingsOperations(() => props.linkId);
  return (
    <Show when={operations.isSuccess && operations.data.length > 0}>
      <div class="px-6 pb-3 text-xs text-ink-muted" role="status">
        <For each={operations.data}>
          {(operation) => (
            <p>
              {operation.needs_attention
                ? t('settingsMail.operationRetry', {
                    action: changeLabel(operation),
                  })
                : t('settingsMail.operationPending', {
                    action: changeLabel(operation),
                  })}
            </p>
          )}
        </For>
      </div>
    </Show>
  );
}
