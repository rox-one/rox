import type {
  WorkConnection,
  WorkConnectionId,
} from '@app/features/work-connections/core/work';
import { t } from '@app/lib/i18n';
import PlusIcon from '@icon/system/regular/plus.svg';
import { Button, cn } from '@ui';
import { createMemo, Index, Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { match } from 'ts-pattern';
import { shownConnections } from '../core/work-stages';
import { CONNECTION_MARK, CONNECTION_NAME } from './work-marks';

const nameOf = (id: WorkConnectionId) =>
  CONNECTION_NAME[id] ?? t('home.factoryMachines');

const stateOf = ({ state }: WorkConnection) =>
  match(state)
    .with('connected', () => t('home.factoryConnected'))
    .with('offline', () => t('home.factoryOffline'))
    .with('attention', () => t('home.factorySignIn'))
    .with('not_connected', 'unknown', () => '')
    .exhaustive();

const DOT: Record<WorkConnection['state'], string> = {
  connected: 'bg-success',
  offline: 'bg-ink-extra-muted',
  attention: 'bg-warning',
  not_connected: 'bg-ink-extra-muted',
  unknown: 'bg-ink-extra-muted',
};

/** What is connected and how it is doing, then what can be connected. */
export function WorkConnections(props: {
  connections: readonly WorkConnection[];
  onOpen: (id: WorkConnectionId) => void;
}) {
  const shown = createMemo(() => shownConnections(props.connections));
  return (
    <ul
      aria-label={t('home.factoryConnections')}
      class="flex flex-wrap gap-2 pb-4 empty:hidden"
    >
      <Index each={shown().made}>
        {(connection) => (
          <li>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => props.onOpen(connection().id)}
            >
              <Dynamic
                component={CONNECTION_MARK[connection().id]}
                class="size-4 shrink-0"
                aria-hidden="true"
              />
              {nameOf(connection().id)}
              <Show when={(connection().units ?? 0) > 1}>
                <span class="tabular-nums text-ink-muted" aria-hidden="true">
                  {connection().units}
                </span>
              </Show>
              <span
                aria-hidden="true"
                class={cn(
                  'size-2 shrink-0 rounded-full',
                  DOT[connection().state]
                )}
              />
              <span
                class={cn(
                  'text-ink-muted',
                  connection().state === 'connected' && 'sr-only'
                )}
              >
                {stateOf(connection())}
              </span>
            </Button>
          </li>
        )}
      </Index>
      <Index each={shown().offered}>
        {(connection) => (
          <li>
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('home.factoryConnect', {
                name: nameOf(connection().id),
              })}
              onClick={() => props.onOpen(connection().id)}
            >
              <PlusIcon class="size-3.5" aria-hidden="true" />
              {nameOf(connection().id)}
            </Button>
          </li>
        )}
      </Index>
    </ul>
  );
}
