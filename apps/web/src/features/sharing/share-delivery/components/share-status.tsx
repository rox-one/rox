import { formatLocale, t } from '@app/lib/i18n';
import { For, Show } from 'solid-js';
import { match } from 'ts-pattern';
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  type RecipientOutcome,
  type ShareNotice,
  type ShareOutcome,
  type ShareTarget,
} from '../core/delivery-plan';
import {
  type ChannelAccessError,
  itemKey,
  type ShareItem,
} from '../core/share-item';

export function ShareNotices(props: { notices: readonly ShareNotice[] }) {
  return (
    <Show when={props.notices.length > 0}>
      <ul class="space-y-1 text-sm text-ink-muted">
        <For each={props.notices}>
          {(notice) => <li>{noticeText(notice)}</li>}
        </For>
      </ul>
    </Show>
  );
}

export function ShareReport(props: {
  outcome: ShareOutcome;
  recipientName: (target: ShareTarget) => string;
}) {
  return (
    <div role="status" class="space-y-2">
      <p class="text-sm text-ink">{headline(props.outcome)}</p>
      <ul class="space-y-1 text-sm text-ink-muted">
        <For each={props.outcome.recipients}>
          {(recipient) => (
            <For
              each={recipientLines(
                recipient,
                props.recipientName(recipient.target)
              )}
            >
              {(line) => <li>{line}</li>}
            </For>
          )}
        </For>
      </ul>
    </div>
  );
}

function noticeText(notice: ShareNotice): string {
  return match(notice)
    .with({ t: 'left-out' }, ({ items }) =>
      t('sharingBulk.leftOut', { count: items.length, names: itemNames(items) })
    )
    .with({ t: 'not-owner' }, ({ items }) =>
      t('sharingBulk.notOwner', {
        count: items.length,
        names: itemNames(items),
      })
    )
    .with({ t: 'split' }, ({ messagesPerRecipient }) =>
      t('sharingBulk.split', {
        messages: messagesPerRecipient,
        limit: MAX_ATTACHMENTS_PER_MESSAGE,
      })
    )
    .exhaustive();
}

function headline(outcome: ShareOutcome): string {
  const missing = outcome.recipients.some(
    (recipient) => recipient.unsent.length > 0
  );
  const summary = missing
    ? t('sharingBulk.notAll')
    : t('sharingBulk.accessNotUpdated');
  return outcome.retryable ? t('sharingBulk.retryHint', { summary }) : summary;
}

const ACCESS_PROBLEM = {
  get failed() {
    return t('sharingBulk.problemFailed');
  },
  get 'not-allowed'() {
    return t('sharingBulk.problemNotAllowed');
  },
  get unsupported() {
    return t('sharingBulk.problemUnsupported');
  },
} as const satisfies Record<ChannelAccessError['kind'], string>;

function recipientLines(recipient: RecipientOutcome, name: string): string[] {
  const unsent = new Set(recipient.unsent.map(itemKey));
  const received = recipient.accessIssues.filter(
    ({ item }) => !unsent.has(itemKey(item))
  );
  const kinds = [...new Set(received.map(({ error }) => error.kind))];
  return [
    ...(recipient.unsent.length > 0
      ? [
          t('sharingBulk.didNotGet', {
            name,
            names: itemNames(recipient.unsent),
          }),
        ]
      : []),
    ...kinds.map((kind) => {
      const items = received
        .filter(({ error }) => error.kind === kind)
        .map(({ item }) => item);
      return t('sharingBulk.gotBut', {
        name,
        names: itemNames(items),
        problem: ACCESS_PROBLEM[kind],
      });
    }),
  ];
}

function itemNames(items: readonly ShareItem[]): string {
  const names = items.map((item) => item.name || t('common.untitled'));
  return new Intl.ListFormat(formatLocale(), { type: 'conjunction' }).format(
    names.length > 3
      ? [
          ...names.slice(0, 2),
          t('sharingBulk.moreItems', { count: names.length - 2 }),
        ]
      : names
  );
}
