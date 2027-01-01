import type {
  WorkConnection,
  WorkConnectionId,
} from '@app/features/work-connections/core/work';

export const FIRST_STEPS = ['address', 'storage', 'agents', 'code'] as const;

export type FirstStep = (typeof FIRST_STEPS)[number];

/** What each step offers first, in order. */
export const STEP_CONNECTIONS = {
  agents: ['claude-code', 'codex'],
  code: ['github', 'gitlab'],
} as const satisfies Record<string, readonly WorkConnectionId[]>;

/** Any of these connected means the person's agents are here. */
const AGENTS: readonly WorkConnectionId[] = [
  'claude-code',
  'codex',
  'cursor',
  'other-agents',
];

const isMade = ({ state }: WorkConnection) =>
  state === 'connected' || state === 'offline' || state === 'attention';

/** Which steps are behind the person. What is not known is not done. */
export function stepsDone(known: {
  address: string | undefined;
  files: number | undefined;
  connections: readonly WorkConnection[];
}): Record<FirstStep, boolean> {
  const made = (ids: readonly WorkConnectionId[]) =>
    known.connections.some(
      (connection) => ids.includes(connection.id) && isMade(connection)
    );
  return {
    address: Boolean(known.address),
    storage: (known.files ?? 0) > 0,
    agents: made(AGENTS),
    code: made(STEP_CONNECTIONS.code),
  };
}
