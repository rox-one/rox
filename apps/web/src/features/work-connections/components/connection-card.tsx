import { t } from '@app/lib/i18n';
import CaretRightIcon from '@icon/system/regular/caret-right.svg';
import { cn } from '@ui';
import { Show } from 'solid-js';
import { match, P } from 'ts-pattern';
import type { WorkConnection } from '../core/work';
import {
  connectionIcon,
  connectionName,
  connectionPurpose,
} from './connection-identity';

/** Where the connection stands, in the person's words. */
function connectionStatus(connection: WorkConnection): string {
  return match(connection)
    .with({ id: 'github', state: 'connected', units: 0 }, () =>
      t('workConnections.statusChooseRepositories')
    )
    .with({ state: 'connected' }, () => t('workConnections.statusConnected'))
    .with({ state: 'offline' }, () => t('workConnections.statusOffline'))
    .with({ reason: 'token_refused' }, () =>
      t('workConnections.statusTokenRefused')
    )
    .with({ state: 'attention' }, () => t('workConnections.statusSignInAgain'))
    .with({ state: 'not_connected' }, () =>
      t('workConnections.statusNotConnected')
    )
    .with({ reason: 'agent_not_reported' }, () =>
      t('workConnections.statusComputerLinked')
    )
    .with({ state: 'unknown' }, () => t('workConnections.statusUnknown'))
    .exhaustive();
}

/** The account, or how much is behind the connection. */
function connectionDetail(connection: WorkConnection): string | undefined {
  if (connection.account) {
    return connection.account.includes('@')
      ? connection.account
      : `@${connection.account}`;
  }
  return connection.id === 'other-agents' && connection.units
    ? t('workConnections.computers', { count: connection.units })
    : undefined;
}

const actionLabel = (connection: WorkConnection): string =>
  match(connection.state)
    .with('not_connected', () => t('workConnections.connect'))
    .with('attention', () => t('workConnections.fix'))
    .with(P.union('connected', 'offline', 'unknown'), () =>
      t('workConnections.open')
    )
    .exhaustive();

/** One connection: the whole card opens its screen. */
export function ConnectionCard(props: {
  connection: WorkConnection;
  onOpen: () => void;
}) {
  const state = () => props.connection.state;
  const needsPerson = () => state() === 'attention' || state() === 'offline';
  return (
    <button
      type="button"
      data-connection={props.connection.id}
      onClick={() => props.onOpen()}
      class="group flex min-w-0 cursor-default flex-col gap-4 rounded-2xl border border-card-line bg-card-fill p-4 text-left outline-none transition-colors hover:border-ink/20 hover:bg-ink/4 focus-visible:outline-2 focus-visible:outline-edge-focus motion-reduce:transition-none"
    >
      <span class="flex w-full min-w-0 items-start gap-3">
        <span
          aria-hidden="true"
          class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-ink/4 text-ink [&_svg]:size-5.5"
        >
          {connectionIcon(props.connection.id)}
        </span>
        <span class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="text-sm font-medium text-ink">
            {connectionName(props.connection.id)}
          </span>
          <span class="text-sm leading-5 text-ink-muted">
            {connectionPurpose(props.connection.id)}
          </span>
        </span>
      </span>
      <span class="mt-auto flex w-full min-w-0 items-center justify-between gap-3 text-xs">
        <span class="flex min-w-0 items-center gap-2 text-ink-muted">
          <span
            aria-hidden="true"
            class={cn(
              'size-2 shrink-0 rounded-full',
              state() === 'connected' && 'bg-success',
              needsPerson() && 'bg-warning',
              (state() === 'not_connected' || state() === 'unknown') &&
                'bg-ink/20'
            )}
          />
          <span class="min-w-0 break-words">
            {connectionStatus(props.connection)}
            <Show when={connectionDetail(props.connection)}>
              {(detail) => (
                <span class="ph-no-capture text-ink-extra-muted">
                  {' '}
                  {detail()}
                </span>
              )}
            </Show>
          </span>
        </span>
        <span
          class={cn(
            'inline-flex shrink-0 items-center gap-1 font-medium',
            state() === 'not_connected' || state() === 'attention'
              ? 'text-accent'
              : 'text-ink-muted group-hover:text-ink'
          )}
        >
          {actionLabel(props.connection)}
          <CaretRightIcon aria-hidden="true" class="size-3" />
        </span>
      </span>
    </button>
  );
}
