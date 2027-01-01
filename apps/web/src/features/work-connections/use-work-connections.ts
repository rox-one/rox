import { repositoryLabel } from '@app/features/agents-view/core/repository';
import { useCodexAgentsAccess } from '@core/codex/flag';
import { useAgentRepositoriesQuery } from '@queries/agent-repositories/repositories';
import { useCodexStatusQuery } from '@queries/auth/codex';
import { useCursorApiKeyStatusQuery } from '@queries/auth/cursor-api-key';
import { useGithubLinkStatusQuery } from '@queries/auth/github-link';
import { queryReadyGate } from '@queries/gate';
import { useRunnableHarnessesQuery } from '@queries/harnesses/harnesses';
import { type Accessor, createMemo } from 'solid-js';
import {
  codexConnection,
  cursorConnection,
  githubConnection,
  machineAgentConnection,
  machinesConnection,
} from './core/connection-state';
import type { WorkConnection } from './core/work';

/**
 * Everything a person can connect, each with its own state. One service that
 * does not answer leaves only its own entry unknown.
 */
export function useWorkConnections(): Accessor<WorkConnection[]> {
  const harnesses = useRunnableHarnessesQuery();
  const cursor = useCursorApiKeyStatusQuery();
  const codexAccess = useCodexAgentsAccess();
  const codex = useCodexStatusQuery(codexAccess);
  const github = useGithubLinkStatusQuery();
  const githubLink = () => (queryReadyGate(github) ? github.data : undefined);
  const linked = () => githubLink()?.status === 'linked';
  const repositories = useAgentRepositoriesQuery(linked);

  const machines = createMemo(() =>
    queryReadyGate(harnesses)
      ? harnesses.data
          // A teammate's machine the viewer may not run on is not theirs.
          .filter(({ access }) => access === 'owner' || access === 'user')
          .map((harness) => ({
            connected: harness.connected,
            lastConnectedAt: harness.last_connected_at ?? undefined,
          }))
      : undefined
  );
  const codexCloud = () => {
    if (!codexAccess()) return { connected: false };
    if (!codex.isSuccess || codex.isPlaceholderData) return undefined;
    return {
      connected: codex.data.connected,
      account: codex.data.email ?? undefined,
    };
  };
  const cursorRegistered = () =>
    cursor.isSuccess && !cursor.isPlaceholderData
      ? cursor.data.registered
      : undefined;
  const githubAccount = () => {
    const link = githubLink();
    return link && { status: link.status, account: link.username };
  };
  const repositoryCount = () =>
    linked() && queryReadyGate(repositories)
      ? new Set(
          repositories.data.repositories.map(({ url }) =>
            repositoryLabel(url).toLowerCase()
          )
        ).size
      : undefined;

  return createMemo((): WorkConnection[] => [
    machineAgentConnection('claude-code', machines()),
    codexConnection(codexCloud(), machines()),
    cursorConnection(cursorRegistered()),
    machinesConnection(machines()),
    githubConnection(githubAccount(), repositoryCount()),
    // Rox has no GitLab connection yet, so there is no state to ask for.
    { id: 'gitlab', state: 'not_connected', reason: 'not_available' },
  ]);
}
