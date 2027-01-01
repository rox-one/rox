import { CursorConnectPage } from '@app/features/settings/CursorConnectPage';
import { SettingsPage } from '@app/features/settings/primitives';
import { t } from '@app/lib/i18n';
import { createEffect, For, type JSX, Match, on, Show, Switch } from 'solid-js';
import { ConnectionCard } from '../components/connection-card';
import {
  closeConnection,
  openConnection,
  openedConnection,
} from '../context/opened-connection';
import type { WorkConnection, WorkConnectionId } from '../core/work';
import { useWorkConnections } from '../use-work-connections';
import { ComputerConnectView } from './ComputerConnectView';
import { GithubConnectView } from './GithubConnectView';
import { GitlabConnectView } from './GitlabConnectView';

const AGENTS: readonly WorkConnectionId[] = [
  'claude-code',
  'codex',
  'cursor',
  'other-agents',
];
const CODE_HOSTS: readonly WorkConnectionId[] = ['github', 'gitlab'];

function ConnectionGroup(props: {
  title: string;
  ids: readonly WorkConnectionId[];
  entry: (id: WorkConnectionId) => WorkConnection | undefined;
}) {
  return (
    <section class="flex flex-col gap-3" aria-label={props.title}>
      <h2 class="text-base font-medium text-ink">{props.title}</h2>
      <div class="grid grid-cols-1 gap-3 @min-[560px]:grid-cols-2">
        {/* By id: a refreshed state must not rebuild the card, nor drop its focus. */}
        <For each={props.ids}>
          {(id) => (
            <Show when={props.entry(id)}>
              {(connection) => (
                <ConnectionCard
                  connection={connection()}
                  onOpen={() => openConnection(id)}
                />
              )}
            </Show>
          )}
        </For>
      </div>
    </section>
  );
}

/** Settings → Agents and code: every connection, and each one's own screen. */
export function WorkConnectionsView() {
  const connections = useWorkConnections();
  const entry = (id: WorkConnectionId) =>
    connections().find((connection) => connection.id === id);
  const computers = () => entry('other-agents')?.units;

  let content: HTMLDivElement | undefined;
  // The list and the screens replace each other: each starts at its top, and
  // going back returns the keyboard to the card that was open.
  createEffect(
    on(
      openedConnection,
      (opened, previous) => {
        if (opened || !previous) return;
        queueMicrotask(() =>
          content
            ?.querySelector<HTMLElement>(`[data-connection="${previous}"]`)
            ?.focus()
        );
      },
      { defer: true }
    )
  );

  const computerView = (
    agent: 'claude-code' | 'codex' | 'other-agents'
  ): JSX.Element => (
    <ComputerConnectView
      agent={agent}
      computers={computers()}
      onBack={closeConnection}
    />
  );

  return (
    <div ref={content} class="h-full min-h-0">
      <Switch
        fallback={
          <SettingsPage
            title={t('workConnections.title')}
            description={t('workConnections.description')}
          >
            <ConnectionGroup
              title={t('workConnections.agents')}
              ids={AGENTS}
              entry={entry}
            />
            <ConnectionGroup
              title={t('workConnections.codeHosts')}
              ids={CODE_HOSTS}
              entry={entry}
            />
          </SettingsPage>
        }
      >
        <Match when={openedConnection() === 'claude-code'}>
          {computerView('claude-code')}
        </Match>
        <Match when={openedConnection() === 'codex'}>
          {computerView('codex')}
        </Match>
        <Match when={openedConnection() === 'other-agents'}>
          {computerView('other-agents')}
        </Match>
        <Match when={openedConnection() === 'cursor'}>
          <CursorConnectPage onClose={closeConnection} />
        </Match>
        <Match when={openedConnection() === 'github' && entry('github')}>
          {(connection) => (
            <GithubConnectView
              connection={connection()}
              onBack={closeConnection}
            />
          )}
        </Match>
        <Match when={openedConnection() === 'gitlab'}>
          <GitlabConnectView onBack={closeConnection} />
        </Match>
      </Switch>
    </div>
  );
}
