/**
 * Starts in progress, one per task. An agent whose computer is off is waited
 * for almost two minutes, so every place that starts a run shares the wait.
 */
import type { Host, ObjectRef, SessionSnapshot } from '@rox-one/extension-sdk';
import { delegate } from './delegate';
import { ExtensionHostError } from './host-ports';
import { runStore } from './run-store';

/** Longest a menu action waits: the host stops a handler after 10 seconds. */
const ACTION_WAIT_MS = 3_000;

export function isStarting(taskId: string | undefined): boolean {
  return taskId !== undefined && runStore.get()?.starting[taskId] === true;
}

/** Delegates unless a start for the task is still waiting. */
export async function startRun(
  host: Host,
  task: ObjectRef<'task'>,
  presetName: string,
  key: string
): Promise<SessionSnapshot> {
  if (isStarting(task.id)) throw new ExtensionHostError('start_pending');
  const store = runStore.get();
  store?.setStarting(task.id, true);
  try {
    return await delegate(host, task, presetName, key);
  } finally {
    store?.setStarting(task.id, false);
  }
}

/** True once `run` is done, false when it is still going after a short wait. */
export async function settledSoon(run: Promise<unknown>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waited = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), ACTION_WAIT_MS);
  });
  try {
    return await Promise.race([run.then(() => true), waited]);
  } finally {
    clearTimeout(timer);
  }
}

const OWN_MESSAGES = new Map<string, string>([
  ['agent_not_ready', 'error_agent_not_ready'],
  ['start_pending', 'error_start_pending'],
  ['preset_not_found', 'error_preset_not_found'],
]);

/** The message key and values that tell a person why a start failed. */
export function startFailure(
  error: unknown
): readonly [key: string, values?: Record<string, string>] {
  const own =
    error instanceof ExtensionHostError && OWN_MESSAGES.get(error.code);
  if (own) return [own];
  const reason =
    error instanceof Error && error.message ? error.message : 'unknown';
  return ['error_host_action_failed', { reason }];
}
