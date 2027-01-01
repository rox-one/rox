import type { WorkConnection, WorkConnectionId } from './work';

/** An answer, or undefined while there is none: still loading, or failed. */
type Answer<T> = T | undefined;

export type Machine = {
  connected: boolean;
  lastConnectedAt?: string;
  /** The agent programs its sessions have named; empty until one has run. */
  programs: readonly string[];
};

const NO_ANSWER = { state: 'unknown', reason: 'no_answer' } as const;

function reachability(
  id: WorkConnectionId,
  machines: readonly Machine[]
): WorkConnection {
  const facts = {
    id,
    units: machines.length,
    lastConnectedAt: machines
      .flatMap((machine) => machine.lastConnectedAt ?? [])
      .sort()
      .at(-1),
  } as const;
  return machines.some((machine) => machine.connected)
    ? { ...facts, state: 'connected' }
    : { ...facts, state: 'offline', reason: 'machine_offline' };
}

/** Any agent on the person's own machines, whichever program it is. */
export function machinesConnection(
  machines: Answer<readonly Machine[]>
): WorkConnection {
  const id = 'other-agents';
  if (!machines) return { id, ...NO_ANSWER };
  return machines.length === 0
    ? { id, state: 'not_connected' }
    : reachability(id, machines);
}

/**
 * An agent that runs on a paired machine. A machine tells which programs it has
 * only through their sessions, so before the first one the answer is unknown.
 */
export function machineAgentConnection(
  id: 'claude-code' | 'codex',
  machines: Answer<readonly Machine[]>
): WorkConnection {
  if (!machines) return { id, ...NO_ANSWER };
  if (machines.length === 0) return { id, state: 'not_connected' };
  const running = machines.filter(({ programs }) => programs.includes(id));
  return running.length === 0
    ? { id, state: 'unknown', reason: 'agent_not_reported' }
    : reachability(id, running);
}

/** Codex runs in its own cloud by a linked account, or on a paired machine. */
export function codexConnection(
  cloud: Answer<{ connected: boolean; account?: string }>,
  machines: Answer<readonly Machine[]>
): WorkConnection {
  if (!cloud) return { id: 'codex', ...NO_ANSWER };
  return cloud.connected
    ? { id: 'codex', state: 'connected', account: cloud.account }
    : machineAgentConnection('codex', machines);
}

export function cursorConnection(registered: Answer<boolean>): WorkConnection {
  if (registered === undefined) return { id: 'cursor', ...NO_ANSWER };
  return { id: 'cursor', state: registered ? 'connected' : 'not_connected' };
}

export function githubConnection(
  link: Answer<{
    status: 'linked' | 'unlinked' | 'reauthentication_required';
    account?: string;
  }>,
  repositories: Answer<number>
): WorkConnection {
  const id = 'github';
  if (!link) return { id, ...NO_ANSWER };
  if (link.status === 'unlinked') return { id, state: 'not_connected' };
  const facts = { id, account: link.account, units: repositories } as const;
  return link.status === 'linked'
    ? { ...facts, state: 'connected' }
    : { ...facts, state: 'attention', reason: 'sign_in_expired' };
}

/** `refused`: GitLab no longer takes the stored token. */
export function gitlabConnection(
  connection: Answer<{ account: string } | null>,
  refused: boolean
): WorkConnection {
  const id = 'gitlab';
  if (connection === undefined) return { id, ...NO_ANSWER };
  if (connection === null) return { id, state: 'not_connected' };
  return refused
    ? { id, ...connection, state: 'attention', reason: 'token_refused' }
    : { id, ...connection, state: 'connected' };
}
